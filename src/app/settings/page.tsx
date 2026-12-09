'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Navigation from '@/components/Navigation';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/context/AuthContext';
import { Profile } from '@/lib/mockData';
import { normalizePhoneToAuthEmail, getAuthHeaders } from '@/lib/authUtils';
import { DojoSettings, DEFAULT_DOJO_SETTINGS, fetchDojoSettings } from '@/lib/dojoSettings';

const roleLabel: Record<string, string> = {
  owner: 'Pemilik / Pengelola Dojo',
  pelatih: 'Pelatih / Sempai',
  ortu: 'Orang Tua / Wali',
};

const labelClass = 'block text-xs font-semibold mb-1.5';
const fieldWrap = 'flex flex-col';

const neuInputStyle: React.CSSProperties = {
  background: 'var(--neu-surface-low)',
  boxShadow: 'var(--neu-shadow-pressed-sm)',
  border: '1px solid var(--neu-border)',
  color: 'var(--md-sys-color-on-surface)',
};

// Reusable M3 Dialog — updated to Neumorphism style
function M3Dialog({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(6px)' }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-3xl p-6"
        style={{
          background: 'var(--neu-surface-high)',
          boxShadow: 'var(--neu-shadow-flat-lg), 0 20px 48px rgba(0,0,0,0.5)',
          border: '1px solid var(--neu-border)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="text-xl font-bold mb-5" style={{ color: 'var(--md-sys-color-on-surface)' }}>{title}</h3>
        {children}
      </div>
    </div>
  );
}

export default function SettingsPage() {
  const { profile, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !profile) {
      router.push('/login');
    }
  }, [loading, profile, router]);
  
  // Own profile states
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [saving, setSaving] = useState(false);
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  // Change own password state
  const [newPassword, setNewPassword] = useState('');
  const [passwordMsg, setPasswordMsg] = useState<{ text: string; error: boolean } | null>(null);
  const [savingPassword, setSavingPassword] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // Centralized Dojo Settings state (owner only)
  const [dojoSettings, setDojoSettings] = useState<DojoSettings>(DEFAULT_DOJO_SETTINGS);
  const [savingDojo, setSavingDojo] = useState(false);
  const [dojoMsg, setDojoMsg] = useState<{ text: string; error: boolean } | null>(null);

  useEffect(() => {
    const savedTheme = localStorage.getItem('theme') as 'dark' | 'light' || 'dark';
    setTheme(savedTheme);
  }, []);

  const handleThemeChange = (newTheme: 'dark' | 'light') => {
    setTheme(newTheme);
    localStorage.setItem('theme', newTheme);
    if (newTheme === 'light') {
      document.documentElement.classList.add('light');
    } else {
      document.documentElement.classList.remove('light');
    }
  };
  const [saved, setSaved] = useState(false);

  // Management states (Owner only)
  const [allProfiles, setAllProfiles] = useState<Profile[]>([]);
  const [loadingProfiles, setLoadingProfiles] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<Profile | null>(null);

  // Form states for CRUD modal
  const [formName, setFormName] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formRole, setFormRole] = useState<'owner' | 'pelatih' | 'ortu'>('ortu');
  const [formPassword, setFormPassword] = useState('');

  const loadAllProfiles = async () => {
    if (profile?.role !== 'owner') return;
    setLoadingProfiles(true);
    const { data } = await supabase.from('profiles').select('*');
    if (data) setAllProfiles(data);
    setLoadingProfiles(false);
  };

  useEffect(() => {
    if (profile) {
      setFullName(profile.full_name);
      setPhone(profile.phone);
      if (profile.role === 'owner') {
        loadAllProfiles();
        fetchDojoSettings().then(setDojoSettings);
      }
    }
  }, [profile]);

  const handleSaveDojoSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingDojo(true);
    setDojoMsg(null);
    const { error } = await supabase
      .from('dojo_settings')
      .upsert({
        ...dojoSettings,
        id: 'default',
        updated_at: new Date().toISOString(),
      });
    setSavingDojo(false);
    if (error) {
      setDojoMsg({ text: `Gagal menyimpan: ${error.message}`, error: true });
    } else {
      setDojoMsg({ text: 'Pengaturan Dojo berhasil disimpan!', error: false });
      setTimeout(() => setDojoMsg(null), 3500);
    }
  };

  const handleSaveOwnProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    setActionError(null);
    const { error } = await supabase.from('profiles').eq('id', profile.id).update({
      full_name: fullName.trim(),
      phone: phone.trim(),
    });
    setSaving(false);
    if (error) {
      setActionError(`Gagal memperbarui profil: ${error.message}`);
      return;
    }
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  };

  const handleChangeOwnPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPassword || newPassword.length < 6) {
      setPasswordMsg({ text: 'Kata sandi minimal 6 karakter.', error: true });
      return;
    }
    setSavingPassword(true);
    setPasswordMsg(null);
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    setSavingPassword(false);
    if (error) {
      setPasswordMsg({ text: 'Gagal memperbarui: ' + error.message, error: true });
    } else {
      setPasswordMsg({ text: '✅ Kata sandi berhasil diperbarui!', error: false });
      setNewPassword('');
    }
  };

  // CRUD Actions
  const openAddUserModal = () => {
    setEditingUser(null);
    setFormName('');
    setFormPhone('');
    setFormRole('ortu');
    setFormPassword('');
    setIsModalOpen(true);
  };

  const openEditUserModal = (user: Profile) => {
    setEditingUser(user);
    setFormName(user.full_name);
    setFormPhone(user.phone);
    setFormRole(user.role as 'owner' | 'pelatih' | 'ortu');
    setFormPassword(''); // blank means do not change password
    setIsModalOpen(true);
  };

  const handleUserSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setActionError(null);

    try {
      if (editingUser) {
        const { error: profErr } = await supabase.from('profiles').eq('id', editingUser.id).update({
          full_name: formName.trim(),
          phone: formPhone.trim(),
          role: formRole,
        });
        if (profErr) {
          throw new Error(profErr.message);
        }

        if (formPassword.trim() !== '') {
          if (formPassword.trim().length < 6) {
            throw new Error('Kata sandi baru minimal 6 karakter.');
          }
          const authHeaders = await getAuthHeaders();
          const res = await fetch('/api/admin/users', {
            method: 'POST',
            headers: authHeaders,
            body: JSON.stringify({
              action: 'update_password',
              userId: editingUser.id,
              password: formPassword.trim(),
            }),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data?.error || 'Gagal memperbarui kata sandi');
        }
      } else {
        if (formPassword.trim().length < 6) {
          throw new Error('Kata sandi pengguna baru wajib minimal 6 karakter.');
        }
        const generatedEmail = normalizePhoneToAuthEmail(formPhone.trim()) || `${String(Date.now()).slice(-8)}@kkidpl.com`;

        const authHeaders = await getAuthHeaders();
        const res = await fetch('/api/admin/users', {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({
            action: 'create',
            email: generatedEmail,
            password: formPassword.trim(),
            fullName: formName.trim(),
            phone: formPhone.trim(),
            role: formRole,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || 'Gagal membuat akun pengguna');
      }
      setIsModalOpen(false);
      loadAllProfiles();
    } catch (err: any) {
      setActionError(err?.message || 'Terjadi kesalahan saat menyimpan akun');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteUser = async (userId: string) => {
    if (userId === profile?.id) {
      setActionError('Anda tidak dapat menghapus akun Anda sendiri.');
      return;
    }
    if (confirm('Apakah Anda yakin ingin menghapus akun pengguna ini?')) {
      setActionError(null);
      try {
        const authHeaders = await getAuthHeaders();
        const res = await fetch('/api/admin/users', {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({
            action: 'delete_user',
            userId,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setActionError(data?.error || 'Gagal menghapus pengguna');
        }
      } catch (err: any) {
        setActionError(err?.message || 'Gagal menghapus pengguna');
      }
      loadAllProfiles();
    }
  };

  return (
    <Navigation>
      <div className="space-y-6 max-w-4xl">
        {/* Header */}
        <div>
          <h2 className="text-3xl font-bold tracking-tight" style={{ color: 'var(--md-sys-color-on-surface)' }}>
            Pengaturan Akun &amp; Profil
          </h2>
          <p className="mt-1 text-sm" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
            Kelola profil pribadi Anda{profile?.role === 'owner' ? ' dan akun seluruh pengguna dojo' : ''}.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left / Top: Own profile info */}
          <div className="lg:col-span-1 space-y-6">
            {/* Profile card */}
            <div
              className="rounded-3xl p-5 flex items-center gap-4 border border-[var(--neu-border)]"
              style={{ background: 'var(--neu-surface)', boxShadow: 'var(--neu-shadow-flat)' }}
            >
              {/* Avatar circle */}
              <div
                className="w-12 h-12 rounded-full flex items-center justify-center text-xl font-bold flex-shrink-0"
                style={{
                  background: 'var(--neu-surface-low)',
                  boxShadow: 'var(--neu-shadow-pressed-sm)',
                  border: '2px solid var(--neu-border)',
                  color: 'var(--md-sys-color-on-surface)',
                }}
              >
                {fullName.charAt(0) || '?'}
              </div>
              <div>
                <p className="text-base font-bold" style={{ color: 'var(--md-sys-color-on-surface)' }}>{fullName || '—'}</p>
                {/* Role badge pill */}
                <span
                  className="inline-block mt-0.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold"
                  style={{
                    background: 'var(--neu-surface-low)',
                    boxShadow: 'var(--neu-shadow-pressed-sm)',
                    border: '1px solid var(--neu-border)',
                    color: 'var(--md-sys-color-on-surface-variant)',
                  }}
                >
                  {profile ? roleLabel[profile.role] || profile.role : '—'}
                </span>
              </div>
            </div>

            {/* Own profile form */}
            <div
              className="rounded-3xl p-6 space-y-4 border border-[var(--neu-border)]"
              style={{ background: 'var(--neu-surface)', boxShadow: 'var(--neu-shadow-flat)' }}
            >
              <h3 className="font-semibold text-sm" style={{ color: 'var(--md-sys-color-on-surface)' }}>Profil Saya</h3>
              <form onSubmit={handleSaveOwnProfile} className="space-y-4">
                <div className={fieldWrap}>
                  <label className={labelClass} style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>Nama Lengkap</label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={e => setFullName(e.target.value)}
                    required
                    className="w-full px-4 py-2.5 rounded-2xl text-sm outline-none transition-all"
                    style={neuInputStyle}
                    onFocus={e => { e.currentTarget.style.boxShadow = 'var(--neu-shadow-pressed-sm), 0 0 0 2px var(--md-sys-color-primary)'; }}
                    onBlur={e => { e.currentTarget.style.boxShadow = 'var(--neu-shadow-pressed-sm)'; }}
                  />
                </div>
                <div className={fieldWrap}>
                  <label className={labelClass} style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>Nomor Telepon</label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={e => setPhone(e.target.value)}
                    placeholder="08xxxxxxxxxx"
                    className="w-full px-4 py-2.5 rounded-2xl text-sm outline-none transition-all"
                    style={neuInputStyle}
                    onFocus={e => { e.currentTarget.style.boxShadow = 'var(--neu-shadow-pressed-sm), 0 0 0 2px var(--md-sys-color-primary)'; }}
                    onBlur={e => { e.currentTarget.style.boxShadow = 'var(--neu-shadow-pressed-sm)'; }}
                  />
                </div>
                <button type="submit" disabled={saving} className="apple-btn w-full py-2.5 text-xs font-semibold cursor-pointer">
                  {saving ? 'Menyimpan...' : '💾 Simpan Perubahan'}
                </button>
                {saved && (
                  <p className="text-xs font-semibold text-center mt-1" style={{ color: 'var(--md-sys-color-tertiary)' }}>
                    ✅ Profil berhasil diperbarui!
                  </p>
                )}
              </form>
            </div>

            {/* Change Password Card */}
            <div
              className="rounded-3xl p-6 space-y-4 border border-[var(--neu-border)]"
              style={{ background: 'var(--neu-surface)', boxShadow: 'var(--neu-shadow-flat)' }}
            >
              <h3 className="font-semibold text-sm animate-fade-in" style={{ color: 'var(--md-sys-color-on-surface)' }}>
                🔑 Ganti Kata Sandi
              </h3>
              <form onSubmit={handleChangeOwnPassword} className="space-y-3">
                <div className={fieldWrap}>
                  <label className={labelClass} style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                    Kata Sandi Baru
                  </label>
                  <input
                    type="password"
                    value={newPassword}
                    onChange={e => setNewPassword(e.target.value)}
                    placeholder="Minimal 6 karakter"
                    className="w-full px-4 py-2.5 rounded-2xl text-sm outline-none transition-all"
                    style={neuInputStyle}
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingPassword}
                  className="apple-btn w-full py-2.5 text-xs font-semibold cursor-pointer"
                >
                  {savingPassword ? 'Menyimpan...' : 'Update Kata Sandi'}
                </button>
                {passwordMsg && (
                  <p
                    className="text-xs font-semibold text-center mt-1"
                    style={{
                      color: passwordMsg.error
                        ? 'var(--md-sys-color-error)'
                        : 'var(--md-sys-color-tertiary)',
                    }}
                  >
                    {passwordMsg.text}
                  </p>
                )}
              </form>
            </div>

            {/* Theme Settings */}
            <div
              className="rounded-3xl p-6 space-y-4 border border-[var(--neu-border)]"
              style={{ background: 'var(--neu-surface)', boxShadow: 'var(--neu-shadow-flat)' }}
            >
              <h3 className="font-semibold text-sm animate-fade-in" style={{ color: 'var(--md-sys-color-on-surface)' }}>Tampilan</h3>
              <div className="flex flex-col gap-2">
                <label className={labelClass} style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>Mode Tema</label>
                {/* Neumorphic segmented control */}
                <div
                  className="flex p-1.5 rounded-2xl gap-1 border border-[var(--neu-border)]"
                  style={{ background: 'var(--neu-surface-low)', boxShadow: 'var(--neu-shadow-pressed)' }}
                >
                  <button
                    type="button"
                    onClick={() => handleThemeChange('dark')}
                    className="flex-1 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer"
                    style={theme === 'dark' ? {
                      background: 'var(--neu-accent-grad)',
                      boxShadow: 'var(--neu-shadow-accent)',
                      color: '#fff',
                    } : {
                      background: 'transparent',
                      color: 'var(--md-sys-color-on-surface-variant)',
                      boxShadow: 'none',
                    }}
                  >
                    🌙 Dark
                  </button>
                  <button
                    type="button"
                    onClick={() => handleThemeChange('light')}
                    className="flex-1 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer"
                    style={theme === 'light' ? {
                      background: 'var(--neu-accent-grad)',
                      boxShadow: 'var(--neu-shadow-accent)',
                      color: '#fff',
                    } : {
                      background: 'transparent',
                      color: 'var(--md-sys-color-on-surface-variant)',
                      boxShadow: 'none',
                    }}
                  >
                    ☀️ Light
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Right / Bottom: User Accounts CRUD list (Owner only) */}
          {profile?.role === 'owner' && (
            <div
              className="lg:col-span-2 rounded-3xl p-6 flex flex-col border border-[var(--neu-border)]"
              style={{ background: 'var(--neu-surface)', boxShadow: 'var(--neu-shadow-flat)' }}
            >
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="font-semibold text-base" style={{ color: 'var(--md-sys-color-on-surface)' }}>Kelola Akun Dojo</h3>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                    Daftar akun pelatih, orang tua, dan pemilik
                  </p>
                </div>
                <button
                  onClick={openAddUserModal}
                  className="apple-btn-secondary px-4 py-1.5 text-xs font-semibold cursor-pointer rounded-2xl"
                >
                  + Tambah Akun
                </button>
              </div>

              {loadingProfiles ? (
                <div className="space-y-2 py-4">
                  {[1, 2, 3].map(i => (
                    <div
                      key={i}
                      className="h-10 animate-pulse rounded-2xl"
                      style={{ background: 'var(--neu-surface-low)', boxShadow: 'var(--neu-shadow-pressed-sm)' }}
                    />
                  ))}
                </div>
              ) : (
                <div
                  className="rounded-3xl border border-[var(--neu-border)] p-0 overflow-hidden"
                  style={{ boxShadow: 'var(--neu-shadow-flat)' }}
                >
                  <div className="overflow-x-auto max-h-[350px] overflow-y-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr style={{ background: 'var(--neu-surface-low)', boxShadow: 'var(--neu-shadow-pressed-sm)' }}>
                          <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-left" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>Nama</th>
                          <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-left" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>Role</th>
                          <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-left" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>Username (No WA)</th>
                          <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-right" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>Aksi</th>
                        </tr>
                      </thead>
                      <tbody>
                        {allProfiles.map((user, idx) => (
                          <tr
                            key={user.id}
                            style={{ borderBottom: idx < allProfiles.length - 1 ? '1px solid var(--neu-border)' : 'none' }}
                            onMouseEnter={e => { e.currentTarget.style.background = 'var(--neu-surface-high)'; }}
                            onMouseLeave={e => { e.currentTarget.style.background = ''; }}
                          >
                            <td className="px-4 py-3 text-sm font-medium" style={{ color: 'var(--md-sys-color-on-surface)' }}>{user.full_name}</td>
                            <td className="px-4 py-3 text-xs capitalize" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>{user.role}</td>
                            <td className="px-4 py-3 text-xs font-mono" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>{user.phone || '—'}</td>
                            <td className="px-4 py-3 text-right text-xs">
                              <button
                                onClick={() => openEditUserModal(user)}
                                className="py-1 px-2 font-semibold rounded-lg transition-all duration-200 cursor-pointer"
                                style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
                                onMouseEnter={e => { e.currentTarget.style.background = 'var(--neu-surface-high)'; }}
                                onMouseLeave={e => { e.currentTarget.style.background = ''; }}
                              >
                                Edit
                              </button>
                              <button
                                onClick={() => handleDeleteUser(user.id)}
                                className="py-1 px-2 font-semibold rounded-lg transition-all duration-200 cursor-pointer"
                                style={{ color: 'var(--md-sys-color-error)' }}
                                onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,82,82,0.08)'; }}
                                onMouseLeave={e => { e.currentTarget.style.background = ''; }}
                              >
                                Hapus
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Centralized Dojo Settings (Owner Only) */}
          {profile?.role === 'owner' && (
            <div
              className="rounded-3xl p-6"
              style={{
                background: 'var(--neu-surface)',
                boxShadow: 'var(--neu-shadow-flat)',
                border: '1px solid var(--neu-border)',
              }}
            >
              <h2 className="text-lg font-bold mb-1" style={{ color: 'var(--md-sys-color-on-surface)' }}>
                Pengaturan Operasional Dojo
              </h2>
              <p className="text-xs mb-4" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                Konfigurasi terpusat rekening bank, nominal iuran default, syarat absensi ujian, dan kontak resmi dojo.
              </p>

              {dojoMsg && (
                <div
                  className="mb-4 px-4 py-2.5 rounded-2xl text-xs font-semibold"
                  style={{
                    background: dojoMsg.error ? 'rgba(255,82,82,0.12)' : 'rgba(105,240,174,0.12)',
                    color: dojoMsg.error ? 'var(--md-sys-color-error)' : 'var(--md-sys-color-tertiary)',
                    border: `1px solid ${dojoMsg.error ? 'rgba(255,82,82,0.3)' : 'rgba(105,240,174,0.3)'}`,
                  }}
                >
                  {dojoMsg.text}
                </div>
              )}

              <form onSubmit={handleSaveDojoSettings} className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className={fieldWrap}>
                    <label className={labelClass} style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>Nama Dojo</label>
                    <input
                      type="text"
                      value={dojoSettings.dojo_name}
                      onChange={e => setDojoSettings(s => ({ ...s, dojo_name: e.target.value }))}
                      className="w-full px-4 py-2.5 rounded-2xl text-sm outline-none"
                      style={neuInputStyle}
                    />
                  </div>
                  <div className={fieldWrap}>
                    <label className={labelClass} style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>Kontak WhatsApp Pengurus</label>
                    <input
                      type="text"
                      value={dojoSettings.whatsapp_contact}
                      onChange={e => setDojoSettings(s => ({ ...s, whatsapp_contact: e.target.value }))}
                      placeholder="62812..."
                      className="w-full px-4 py-2.5 rounded-2xl text-sm outline-none"
                      style={neuInputStyle}
                    />
                  </div>
                  <div className={fieldWrap}>
                    <label className={labelClass} style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>Nama Bank Pembayaran</label>
                    <input
                      type="text"
                      value={dojoSettings.bank_name}
                      onChange={e => setDojoSettings(s => ({ ...s, bank_name: e.target.value }))}
                      className="w-full px-4 py-2.5 rounded-2xl text-sm outline-none"
                      style={neuInputStyle}
                    />
                  </div>
                  <div className={fieldWrap}>
                    <label className={labelClass} style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>Nomor Rekening</label>
                    <input
                      type="text"
                      value={dojoSettings.bank_account_number}
                      onChange={e => setDojoSettings(s => ({ ...s, bank_account_number: e.target.value }))}
                      className="w-full px-4 py-2.5 rounded-2xl text-sm outline-none font-mono"
                      style={neuInputStyle}
                    />
                  </div>
                  <div className={fieldWrap}>
                    <label className={labelClass} style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>Atas Nama Rekening</label>
                    <input
                      type="text"
                      value={dojoSettings.bank_account_holder}
                      onChange={e => setDojoSettings(s => ({ ...s, bank_account_holder: e.target.value }))}
                      className="w-full px-4 py-2.5 rounded-2xl text-sm outline-none"
                      style={neuInputStyle}
                    />
                  </div>
                  <div className={fieldWrap}>
                    <label className={labelClass} style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>Iuran Bulanan Default (Rp)</label>
                    <input
                      type="number"
                      min={0}
                      value={dojoSettings.default_monthly_fee}
                      onChange={e => setDojoSettings(s => ({ ...s, default_monthly_fee: Number(e.target.value) || 0 }))}
                      className="w-full px-4 py-2.5 rounded-2xl text-sm outline-none"
                      style={neuInputStyle}
                    />
                  </div>
                  <div className={fieldWrap}>
                    <label className={labelClass} style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>Syarat Min. Absensi Ujian (%)</label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={dojoSettings.exam_min_attendance_pct}
                      onChange={e => setDojoSettings(s => ({ ...s, exam_min_attendance_pct: Number(e.target.value) || 0 }))}
                      className="w-full px-4 py-2.5 rounded-2xl text-sm outline-none"
                      style={neuInputStyle}
                    />
                  </div>
                  <div className={fieldWrap}>
                    <label className={labelClass} style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>Link Google Maps Dojo</label>
                    <input
                      type="url"
                      value={dojoSettings.maps_url}
                      onChange={e => setDojoSettings(s => ({ ...s, maps_url: e.target.value }))}
                      className="w-full px-4 py-2.5 rounded-2xl text-sm outline-none"
                      style={neuInputStyle}
                    />
                  </div>
                </div>
                <div className={fieldWrap}>
                  <label className={labelClass} style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>Alamat Lengkap Dojo</label>
                  <input
                    type="text"
                    value={dojoSettings.address}
                    onChange={e => setDojoSettings(s => ({ ...s, address: e.target.value }))}
                    className="w-full px-4 py-2.5 rounded-2xl text-sm outline-none"
                    style={neuInputStyle}
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingDojo}
                    className="px-6 py-2.5 rounded-2xl text-sm font-bold text-white transition-all cursor-pointer disabled:opacity-50"
                    style={{ background: 'linear-gradient(135deg, #c2185b, #880e4f)' }}
                  >
                    {savingDojo ? 'Menyimpan...' : 'Simpan Pengaturan Dojo'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {actionError && (
            <div
              className="rounded-2xl px-4 py-3 text-xs font-semibold"
              style={{
                background: 'rgba(255,82,82,0.12)',
                color: 'var(--md-sys-color-error)',
                border: '1px solid rgba(255,82,82,0.3)',
              }}
            >
              ⚠️ {actionError}
            </div>
          )}
        </div>

        {/* Modal User CRUD Form */}
        <M3Dialog open={isModalOpen} onClose={() => setIsModalOpen(false)} title={editingUser ? 'Edit Akun Pengguna' : 'Tambah Akun Baru'}>
          <form onSubmit={handleUserSubmit} className="space-y-4 animate-fade-in">
            <div className={fieldWrap}>
              <label className={labelClass} style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>Nama Lengkap *</label>
              <input
                type="text"
                required
                value={formName}
                onChange={e => setFormName(e.target.value)}
                placeholder="Masukkan nama"
                className="w-full px-4 py-2.5 rounded-2xl text-sm outline-none transition-all"
                style={neuInputStyle}
                onFocus={e => { e.currentTarget.style.boxShadow = 'var(--neu-shadow-pressed-sm), 0 0 0 2px var(--md-sys-color-primary)'; }}
                onBlur={e => { e.currentTarget.style.boxShadow = 'var(--neu-shadow-pressed-sm)'; }}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className={fieldWrap}>
                <label className={labelClass} style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>No WhatsApp / Phone *</label>
                <input
                  type="tel"
                  required
                  value={formPhone}
                  onChange={e => setFormPhone(e.target.value)}
                  placeholder="08xxxxx..."
                  className="w-full px-4 py-2.5 rounded-2xl text-sm outline-none transition-all"
                  style={neuInputStyle}
                  onFocus={e => { e.currentTarget.style.boxShadow = 'var(--neu-shadow-pressed-sm), 0 0 0 2px var(--md-sys-color-primary)'; }}
                  onBlur={e => { e.currentTarget.style.boxShadow = 'var(--neu-shadow-pressed-sm)'; }}
                />
              </div>
              <div className={fieldWrap}>
                <label className={labelClass} style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>Hak Akses (Role)</label>
                <select
                  value={formRole}
                  onChange={e => setFormRole(e.target.value as any)}
                  className="w-full px-4 py-2.5 rounded-2xl text-sm outline-none transition-all"
                  style={neuInputStyle}
                >
                  <option value="ortu">Orang Tua / Wali</option>
                  <option value="pelatih">Pelatih / Sempai</option>
                  <option value="owner">Pemilik / Owner</option>
                </select>
              </div>
            </div>

            <div className={fieldWrap}>
              <label className={labelClass} style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                {editingUser ? 'Sandi Baru (Kosongkan jika tak diubah)' : 'Kata Sandi *'}
              </label>
              <input
                type="password"
                required={!editingUser}
                value={formPassword}
                onChange={e => setFormPassword(e.target.value)}
                placeholder={editingUser ? '••••••••' : 'Sandi masuk'}
                className="w-full px-4 py-2.5 rounded-2xl text-sm outline-none transition-all"
                style={neuInputStyle}
                onFocus={e => { e.currentTarget.style.boxShadow = 'var(--neu-shadow-pressed-sm), 0 0 0 2px var(--md-sys-color-primary)'; }}
                onBlur={e => { e.currentTarget.style.boxShadow = 'var(--neu-shadow-pressed-sm)'; }}
              />
              <p className="text-[10px] mt-1 opacity-60" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                {editingUser ? 'Isi hanya jika ingin mengubah sandi pengguna.' : 'Sandi default jika kosong adalah: 123456'}
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-4" style={{ borderTop: '1px solid var(--neu-border)' }}>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="apple-btn-secondary px-5 py-2.5 text-sm cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="apple-btn px-5 py-2.5 text-sm cursor-pointer"
              >
                Simpan
              </button>
            </div>
          </form>
        </M3Dialog>

        {/* ===== DANGER ZONE ===== */}
        {profile?.role === 'owner' && <DangerZone />}

      </div>
    </Navigation>
  );
}

// ─── DANGER ZONE COMPONENT ─────────────────────────────────────────────────────
const TABLES_CONFIG = [
  { key: 'attendance_students',     label: 'Absensi Siswa',       icon: '📋', desc: 'Semua rekaman kehadiran latihan' },
  { key: 'attendance_coaches',      label: 'Absensi Pelatih',     icon: '📋', desc: 'Semua rekaman kehadiran pelatih' },
  { key: 'fees',                    label: 'Data Iuran',          icon: '💰', desc: 'Semua data pembayaran iuran bulanan' },
  { key: 'finance_transactions',    label: 'Transaksi Keuangan',  icon: '💳', desc: 'Semua transaksi pemasukan & pengeluaran' },
  { key: 'exam_participants',       label: 'Peserta Ujian',       icon: '🥋', desc: 'Data keikutsertaan ujian sabuk' },
  { key: 'belt_exams',              label: 'Ujian Sabuk',         icon: '🎖️', desc: 'Jadwal & histori ujian kenaikan sabuk' },
  { key: 'tournament_participants', label: 'Peserta Turnamen',    icon: '🏆', desc: 'Data keikutsertaan turnamen' },
  { key: 'tournaments',             label: 'Turnamen',            icon: '🏆', desc: 'Semua data turnamen karate' },
  { key: 'registrations',           label: 'Pendaftaran Masuk',   icon: '📝', desc: 'Formulir pendaftaran siswa baru' },
  { key: 'notifications',           label: 'Notifikasi',          icon: '🔔', desc: 'Semua notifikasi sistem' },
  { key: 'curriculum_materials',    label: 'Materi Kurikulum',    icon: '📚', desc: 'Video, PDF, dan materi latihan' },
  { key: 'class_students',          label: 'Enrollment Kelas',    icon: '🏫', desc: 'Relasi siswa dengan kelas' },
  { key: 'students',                label: 'Data Siswa',          icon: '👤', desc: 'Semua profil siswa & orang tua' },
  { key: 'coaches',                 label: 'Data Pelatih',        icon: '🧑‍🏫', desc: 'Semua profil pelatih & honor' },
  { key: 'classes',                 label: 'Data Kelas',          icon: '📅', desc: 'Semua sesi kelas latihan' },
];

function DangerZone() {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loadingCounts, setLoadingCounts] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmText, setConfirmText] = useState('');
  const [showConfirm, setShowConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteLog, setDeleteLog] = useState<string[]>([]);
  const [done, setDone] = useState(false);
  const [deleteMode, setDeleteMode] = useState<'selected' | 'all'>('selected');

  const loadCounts = async () => {
    setLoadingCounts(true);
    const results = await Promise.all(
      TABLES_CONFIG.map(async (t) => {
        try {
          const res = await supabase.from(t.key).select('*', { count: 'exact', head: true });
          return { key: t.key, count: res.count ?? 0 };
        } catch {
          return { key: t.key, count: 0 };
        }
      })
    );
    const map: Record<string, number> = {};
    results.forEach(r => { map[r.key] = r.count; });
    setCounts(map);
    setLoadingCounts(false);
  };

  useEffect(() => { loadCounts(); }, []);

  const toggleTable = (key: string) => {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  };

  const selectAll = () => setSelected(new Set(TABLES_CONFIG.map(t => t.key)));
  const clearAll = () => setSelected(new Set());

  const openConfirm = (mode: 'selected' | 'all') => {
    setDeleteMode(mode);
    setConfirmText('');
    setDeleteLog([]);
    setDone(false);
    setShowConfirm(true);
  };

  const handleDelete = async () => {
    if (confirmText !== 'HAPUS') return;
    setDeleting(true);
    const log: string[] = [];

    const targets = deleteMode === 'all'
      ? TABLES_CONFIG.map(t => t.key)
      : [...selected];

    for (const tableKey of targets) {
      const cfg = TABLES_CONFIG.find(t => t.key === tableKey);
      try {
        // Delete all rows — Supabase requires a filter; use neq with tautological filter
        // Note: class_students uses composite primary key (class_id, student_id) without an id column
        const res = tableKey === 'class_students'
          ? await (supabase as any).from(tableKey).delete().neq('class_id', '00000000-0000-0000-0000-000000000000')
          : await (supabase as any).from(tableKey).delete().neq('id', '00000000-0000-0000-0000-000000000000');
        if (res.error) {
          log.push(`❌ ${cfg?.label || tableKey}: ${res.error.message}`);
        } else {
          log.push(`✅ ${cfg?.label || tableKey}: berhasil dikosongkan`);
        }
      } catch (err: any) {
        log.push(`❌ ${cfg?.label || tableKey}: ${err?.message || 'Error tidak diketahui'}`);
      }
    }

    setDeleteLog(log);
    setDeleting(false);
    setDone(true);
    loadCounts();
  };

  return (
    <>
      <div
        className="mt-8 rounded-3xl overflow-hidden"
        style={{ border: '1px solid var(--md-sys-color-error)', background: 'var(--neu-surface)', boxShadow: 'var(--neu-shadow-flat)' }}
      >
        {/* Header */}
        <div className="px-6 py-4 flex items-center gap-3" style={{ background: 'rgba(255,82,82,0.08)' }}>
          <div
            className="w-8 h-8 rounded-full flex items-center justify-center text-base flex-shrink-0"
            style={{ background: 'var(--md-sys-color-error)', color: '#fff' }}
          >
            ⚠️
          </div>
          <div>
            <h3 className="font-bold text-base" style={{ color: 'var(--md-sys-color-error)' }}>Danger Zone — Hapus Data Supabase</h3>
            <p className="text-xs mt-0.5" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
              Hapus data dari database Supabase secara permanen. Tindakan ini <strong>tidak dapat dibatalkan</strong>.
            </p>
          </div>
          <button
            onClick={loadCounts}
            disabled={loadingCounts}
            className="ml-auto text-xs px-3 py-1.5 rounded-full cursor-pointer transition-all duration-200 flex-shrink-0 border border-[var(--neu-border)]"
            style={{ background: 'var(--neu-surface-low)', boxShadow: 'var(--neu-shadow-pressed-sm)', color: 'var(--md-sys-color-on-surface-variant)' }}
            onMouseEnter={e => { e.currentTarget.style.boxShadow = 'var(--neu-shadow-hover-sm)'; }}
            onMouseLeave={e => { e.currentTarget.style.boxShadow = 'var(--neu-shadow-pressed-sm)'; }}
          >
            {loadingCounts ? '⟳ Memuat...' : '↺ Refresh Jumlah'}
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Select controls */}
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
              Pilih tabel yang akan dihapus ({selected.size} dipilih):
            </p>
            <div className="flex gap-2">
              <button
                onClick={selectAll}
                className="text-xs px-3 py-1 rounded-full cursor-pointer transition-all duration-200 border border-[var(--neu-border)]"
                style={{ background: 'var(--neu-surface-low)', boxShadow: 'var(--neu-shadow-pressed-sm)', color: 'var(--md-sys-color-on-surface)' }}
                onMouseEnter={e => { e.currentTarget.style.boxShadow = 'var(--neu-shadow-hover-sm)'; }}
                onMouseLeave={e => { e.currentTarget.style.boxShadow = 'var(--neu-shadow-pressed-sm)'; }}
              >
                Pilih Semua
              </button>
              <button
                onClick={clearAll}
                className="text-xs px-3 py-1 rounded-full cursor-pointer transition-all duration-200 border border-[var(--neu-border)]"
                style={{ background: 'var(--neu-surface-low)', boxShadow: 'var(--neu-shadow-pressed-sm)', color: 'var(--md-sys-color-on-surface)' }}
                onMouseEnter={e => { e.currentTarget.style.boxShadow = 'var(--neu-shadow-hover-sm)'; }}
                onMouseLeave={e => { e.currentTarget.style.boxShadow = 'var(--neu-shadow-pressed-sm)'; }}
              >
                Hapus Pilihan
              </button>
            </div>
          </div>

          {/* Table grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {TABLES_CONFIG.map(t => {
              const isChecked = selected.has(t.key);
              const count = counts[t.key] ?? '—';
              return (
                <label
                  key={t.key}
                  className="flex items-start gap-3 p-3 rounded-xl cursor-pointer transition-all select-none"
                  style={{
                    background: isChecked ? 'rgba(255,82,82,0.08)' : 'var(--neu-surface-low)',
                    border: isChecked ? '1.5px solid var(--md-sys-color-error)' : '1px solid var(--neu-border)',
                    boxShadow: isChecked ? 'none' : 'var(--neu-shadow-pressed-sm)',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={() => toggleTable(t.key)}
                    className="mt-0.5 flex-shrink-0 accent-red-500"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm">{t.icon}</span>
                      <span className="text-xs font-bold truncate" style={{ color: 'var(--md-sys-color-on-surface)' }}>{t.label}</span>
                      <span
                        className="ml-auto text-[10px] font-mono px-1.5 py-0.5 rounded-full flex-shrink-0"
                        style={{
                          background: loadingCounts ? 'var(--neu-surface-high)' : (counts[t.key] > 0 ? 'rgba(255,82,82,0.15)' : 'var(--neu-surface-high)'),
                          color: counts[t.key] > 0 ? 'var(--md-sys-color-error)' : 'var(--md-sys-color-on-surface-variant)',
                        }}
                      >
                        {loadingCounts ? '...' : count} baris
                      </span>
                    </div>
                    <p className="text-[10px] mt-0.5 opacity-60 truncate" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>{t.desc}</p>
                  </div>
                </label>
              );
            })}
          </div>

          {/* Action buttons */}
          <div className="flex flex-col sm:flex-row gap-3 pt-2" style={{ borderTop: '1px solid var(--neu-border)' }}>
            {/* Hapus Terpilih — secondary neu with error coloring */}
            <button
              onClick={() => openConfirm('selected')}
              disabled={selected.size === 0}
              className="flex-1 px-5 py-3 rounded-2xl text-sm font-bold cursor-pointer transition-all duration-200 border"
              style={{
                background: 'var(--neu-surface-low)',
                boxShadow: selected.size > 0 ? 'var(--neu-shadow-pressed-sm)' : 'var(--neu-shadow-pressed-sm)',
                border: `1px solid ${selected.size > 0 ? 'var(--md-sys-color-error)' : 'var(--neu-border)'}`,
                color: selected.size > 0 ? 'var(--md-sys-color-error)' : 'var(--md-sys-color-on-surface-variant)',
                opacity: selected.size === 0 ? 0.5 : 1,
              }}
              onMouseEnter={e => { if (selected.size > 0) e.currentTarget.style.background = 'rgba(255,82,82,0.08)'; }}
              onMouseLeave={e => { e.currentTarget.style.background = 'var(--neu-surface-low)'; }}
            >
              🗑️ Hapus {selected.size} Tabel Dipilih
            </button>
            {/* Hapus SEMUA — apple-btn with error gradient override */}
            <button
              onClick={() => openConfirm('all')}
              className="flex-1 px-5 py-3 rounded-2xl text-sm font-bold cursor-pointer transition-all duration-200"
              style={{
                background: 'linear-gradient(145deg, #e53935, #b71c1c)',
                boxShadow: '4px 4px 10px rgba(183,28,28,0.5), -2px -2px 6px rgba(255,100,100,0.15)',
                color: '#fff',
                border: 'none',
              }}
              onMouseEnter={e => { e.currentTarget.style.background = 'linear-gradient(145deg, #ef5350, #c62828)'; }}
              onMouseLeave={e => { e.currentTarget.style.background = 'linear-gradient(145deg, #e53935, #b71c1c)'; }}
            >
              ⚠️ Hapus SEMUA Data ({TABLES_CONFIG.length} Tabel)
            </button>
          </div>
        </div>
      </div>

      {/* ── Konfirmasi Modal ── */}
      {showConfirm && (
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center p-4"
          style={{ background: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(6px)' }}
          onClick={() => !deleting && !done && setShowConfirm(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl overflow-hidden"
            style={{
              background: 'var(--neu-surface-high)',
              boxShadow: 'var(--neu-shadow-flat-lg), 0 20px 48px rgba(0,0,0,0.5)',
              border: '1px solid var(--md-sys-color-error)',
            }}
            onClick={e => e.stopPropagation()}
          >
            {done ? (
              /* ── Hasil Delete ── */
              <div className="p-6 space-y-4">
                <h3 className="font-bold text-lg" style={{ color: 'var(--md-sys-color-on-surface)' }}>
                  Proses Selesai ✅
                </h3>
                <div className="space-y-1.5 max-h-64 overflow-y-auto">
                  {deleteLog.map((line, i) => (
                    <p key={i} className="text-xs font-mono" style={{ color: line.startsWith('✅') ? '#34d399' : '#f87171' }}>
                      {line}
                    </p>
                  ))}
                </div>
                <button
                  onClick={() => setShowConfirm(false)}
                  className="apple-btn w-full py-3 text-sm font-bold cursor-pointer"
                >
                  Tutup
                </button>
              </div>
            ) : (
              /* ── Form Konfirmasi ── */
              <div className="p-6 space-y-5">
                <div className="flex items-center gap-3">
                  <div
                    className="w-10 h-10 rounded-full flex items-center justify-center text-xl flex-shrink-0"
                    style={{ background: 'var(--md-sys-color-error)', color: '#fff' }}
                  >
                    🗑️
                  </div>
                  <div>
                    <h3 className="font-bold text-base" style={{ color: 'var(--md-sys-color-on-surface)' }}>
                      Konfirmasi Hapus Data
                    </h3>
                    <p className="text-xs opacity-70" style={{ color: 'var(--md-sys-color-on-surface)' }}>
                      {deleteMode === 'all' ? `Semua ${TABLES_CONFIG.length} tabel` : `${selected.size} tabel dipilih`} akan dikosongkan
                    </p>
                  </div>
                </div>

                <div className="p-3 rounded-xl text-xs space-y-1" style={{ background: 'rgba(255,82,82,0.08)', border: '1px solid var(--md-sys-color-error)' }}>
                  <p className="font-bold" style={{ color: 'var(--md-sys-color-error)' }}>Tabel yang akan dihapus:</p>
                  {(deleteMode === 'all' ? TABLES_CONFIG : TABLES_CONFIG.filter(t => selected.has(t.key))).map(t => (
                    <p key={t.key} className="flex justify-between" style={{ color: 'var(--md-sys-color-on-surface)' }}>
                      <span>{t.icon} {t.label}</span>
                      <span className="font-mono opacity-60">{counts[t.key] ?? 0} baris</span>
                    </p>
                  ))}
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-semibold" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                    Ketik <code className="px-1 rounded" style={{ background: 'var(--md-sys-color-error-container)', color: 'var(--md-sys-color-on-error-container)' }}>HAPUS</code> untuk konfirmasi:
                  </label>
                  <input
                    type="text"
                    value={confirmText}
                    onChange={e => setConfirmText(e.target.value)}
                    placeholder="Ketik HAPUS di sini..."
                    className="w-full px-4 py-2.5 rounded-xl text-sm outline-none transition-all"
                    style={{
                      background: 'var(--neu-surface-low)',
                      boxShadow: 'var(--neu-shadow-pressed-sm)',
                      color: 'var(--md-sys-color-on-surface)',
                      border: `1px solid ${confirmText === 'HAPUS' ? 'var(--md-sys-color-error)' : 'var(--neu-border)'}`,
                    }}
                    autoFocus
                  />
                </div>

                <div className="flex gap-3">
                  <button
                    onClick={() => setShowConfirm(false)}
                    disabled={deleting}
                    className="apple-btn-secondary flex-1 py-2.5 text-sm font-semibold cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    onClick={handleDelete}
                    disabled={confirmText !== 'HAPUS' || deleting}
                    className="flex-1 py-2.5 rounded-2xl text-sm font-bold cursor-pointer transition-all duration-200"
                    style={{
                      background: confirmText === 'HAPUS' && !deleting ? 'linear-gradient(145deg, #e53935, #b71c1c)' : 'var(--neu-surface-low)',
                      boxShadow: confirmText === 'HAPUS' && !deleting ? '4px 4px 10px rgba(183,28,28,0.5), -2px -2px 6px rgba(255,100,100,0.15)' : 'var(--neu-shadow-pressed-sm)',
                      color: confirmText === 'HAPUS' && !deleting ? '#fff' : 'var(--md-sys-color-on-surface-variant)',
                      border: `1px solid ${confirmText === 'HAPUS' && !deleting ? 'transparent' : 'var(--neu-border)'}`,
                      opacity: confirmText !== 'HAPUS' ? 0.5 : 1,
                    }}
                  >
                    {deleting ? '⏳ Menghapus...' : '🗑️ Hapus Sekarang'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
