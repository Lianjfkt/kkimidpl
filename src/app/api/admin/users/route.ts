import crypto from 'crypto';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { normalizePhoneToAuthEmail } from '@/lib/authUtils';

const VALID_ROLES = new Set(['owner', 'pelatih', 'ortu']);

function getSupabaseAdmin() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!supabaseUrl || !serviceRoleKey) {
    return null;
  }
  return createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function generateTempPassword(): string {
  return `Kki-${crypto.randomBytes(5).toString('hex')}`;
}

export async function POST(request: NextRequest) {
  try {
    const supabaseAdmin = getSupabaseAdmin();
    if (!supabaseAdmin) {
      return NextResponse.json(
        { error: 'Konfigurasi server belum lengkap: SUPABASE_SERVICE_ROLE_KEY wajib diset di environment.' },
        { status: 500 }
      );
    }

    // Security Guard: Authenticate and authorize Owner
    const authHeader = request.headers.get('authorization');
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
    let currentUserId: string | null = null;
    let isOwner = false;

    if (token) {
      const { data: userData, error: userError } = await supabaseAdmin.auth.getUser(token);
      if (!userError && userData?.user?.id) {
        currentUserId = userData.user.id;
        const { data: profile } = await supabaseAdmin
          .from('profiles')
          .select('role')
          .eq('id', currentUserId)
          .maybeSingle();

        if (profile?.role === 'owner') {
          isOwner = true;
        }
      }
    }

    if (!isOwner) {
      return NextResponse.json(
        { error: 'Akses ditolak. Tindakan ini memerlukan token sesi valid dengan hak akses Owner.' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const { action = 'create', email, password, fullName, phone, role = 'ortu', userId } = body;

    // Action 1: Create new user
    if (action === 'create') {
      if (!email || !password) {
        return NextResponse.json({ error: 'Email dan kata sandi wajib diisi' }, { status: 400 });
      }
      if (!VALID_ROLES.has(role)) {
        return NextResponse.json({ error: 'Role tidak valid. Pilih owner, pelatih, atau ortu.' }, { status: 400 });
      }
      if (String(password).length < 6) {
        return NextResponse.json({ error: 'Kata sandi minimal 6 karakter.' }, { status: 400 });
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).trim())) {
        return NextResponse.json({ error: 'Format email tidak valid.' }, { status: 400 });
      }

      const { data, error } = await supabaseAdmin.auth.admin.createUser({
        email: String(email).trim(),
        password: String(password),
        email_confirm: true,
        user_metadata: {
          full_name: fullName || '',
          role,
          phone: phone || '',
        },
      });

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }

      if (data?.user?.id) {
        const { data: existingProfile } = await supabaseAdmin
          .from('profiles')
          .select('id')
          .eq('id', data.user.id)
          .maybeSingle();

        if (!existingProfile) {
          const { error: profErr } = await supabaseAdmin.from('profiles').insert({
            id: data.user.id,
            full_name: fullName || '',
            role,
            phone: phone || '',
            avatar_url: '',
            created_at: new Date().toISOString(),
          });
          if (profErr) {
            return NextResponse.json({ error: profErr.message }, { status: 400 });
          }
        }
      }

      return NextResponse.json({
        success: true,
        userId: data.user?.id,
      });
    }

    // Action 2: Update password by Admin
    if (action === 'update_password') {
      if (!userId || !password) {
        return NextResponse.json({ error: 'User ID dan kata sandi baru wajib diisi' }, { status: 400 });
      }
      if (String(password).length < 6) {
        return NextResponse.json({ error: 'Kata sandi minimal 6 karakter.' }, { status: 400 });
      }

      const { error } = await supabaseAdmin.auth.admin.updateUserById(userId, {
        password: String(password),
      });

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }

      return NextResponse.json({ success: true, message: 'Kata sandi berhasil diperbarui.' });
    }

    // Action 3: Delete user by Admin
    if (action === 'delete_user') {
      if (!userId) {
        return NextResponse.json({ error: 'User ID wajib diisi' }, { status: 400 });
      }
      if (userId === currentUserId) {
        return NextResponse.json({ error: 'Tidak dapat menghapus akun Anda sendiri.' }, { status: 400 });
      }

      const { error: authDelErr } = await supabaseAdmin.auth.admin.deleteUser(userId);
      if (authDelErr) {
        return NextResponse.json({ error: authDelErr.message }, { status: 400 });
      }

      const { error: profDelErr } = await supabaseAdmin.from('profiles').delete().eq('id', userId);
      if (profDelErr) {
        return NextResponse.json({ error: profDelErr.message }, { status: 400 });
      }

      return NextResponse.json({ success: true, message: 'Pengguna berhasil dihapus.' });
    }

    // Action 4: Sync/Provision all parent accounts from students table
    if (action === 'sync_parents') {
      const { data: students, error: studErr } = await supabaseAdmin
        .from('students')
        .select('id, full_name, parent_name, phone, parent_id');

      if (studErr) {
        return NextResponse.json({ error: studErr.message }, { status: 400 });
      }

      const parentMap = new Map<string, { phone: string; parentName: string; studentIds: string[] }>();
      students?.forEach((s) => {
        const rawPhone = (s.phone || '').trim();
        const digits = rawPhone.replace(/\D/g, '');
        if (!digits) return;
        const email = normalizePhoneToAuthEmail(rawPhone);
        const cleanDigits = email.split('@')[0];
        if (!parentMap.has(email)) {
          parentMap.set(email, {
            phone: cleanDigits,
            parentName: s.parent_name || `Orang Tua ${s.full_name}`,
            studentIds: [],
          });
        }
        parentMap.get(email)!.studentIds.push(s.id);
      });

      // Paginate through all auth users so >50 users are handled properly
      const existingAuthByEmail = new Map<string, string>();
      let page = 1;
      const perPage = 1000;
      while (true) {
        const { data: pageData, error: listErr } = await supabaseAdmin.auth.admin.listUsers({
          page,
          perPage,
        });
        if (listErr || !pageData?.users?.length) break;
        for (const u of pageData.users) {
          if (u.email) existingAuthByEmail.set(u.email.toLowerCase(), u.id);
        }
        if (pageData.users.length < perPage) break;
        page += 1;
      }

      let createdCount = 0;
      let linkedCount = 0;
      const skippedProtectedRoles: string[] = [];

      for (const [email, info] of Array.from(parentMap.entries())) {
        let targetUserId: string | null = existingAuthByEmail.get(email.toLowerCase()) || null;

        if (!targetUserId) {
          const tempPassword = generateTempPassword();
          const { data: newUser, error: createErr } = await supabaseAdmin.auth.admin.createUser({
            email,
            password: tempPassword,
            email_confirm: true,
            user_metadata: {
              full_name: info.parentName,
              phone: info.phone,
              role: 'ortu',
            },
          });

          if (!createErr && newUser?.user?.id) {
            targetUserId = newUser.user.id;
            createdCount++;
          }
        }

        if (!targetUserId) continue;

        const { data: existingProfile } = await supabaseAdmin
          .from('profiles')
          .select('id, role')
          .eq('id', targetUserId)
          .maybeSingle();

        if (!existingProfile) {
          await supabaseAdmin.from('profiles').insert({
            id: targetUserId,
            full_name: info.parentName,
            role: 'ortu',
            phone: info.phone,
            avatar_url: '',
            created_at: new Date().toISOString(),
          });
        } else if (existingProfile.role === 'owner' || existingProfile.role === 'pelatih') {
          // Never downgrade an owner or pelatih to ortu
          skippedProtectedRoles.push(info.phone);
        } else if (existingProfile.role !== 'ortu') {
          await supabaseAdmin.from('profiles').update({ phone: info.phone }).eq('id', targetUserId);
        }

        for (const studentId of info.studentIds) {
          const { error: linkErr } = await supabaseAdmin
            .from('students')
            .update({ parent_id: targetUserId })
            .eq('id', studentId);
          if (!linkErr) linkedCount++;
        }
      }

      return NextResponse.json({
        success: true,
        message: `Sinkronisasi selesai. ${createdCount} akun baru dibuat (sandi acak sementara), ${linkedCount} penautan data siswa berhasil.${
          skippedProtectedRoles.length > 0 ? ` (${skippedProtectedRoles.length} akun Owner/Pelatih dipertahankan role-nya).` : ''
        }`,
        createdCount,
        linkedCount,
        totalParents: parentMap.size,
      });
    }

    return NextResponse.json({ error: 'Aksi tidak dikenal' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Terjadi kesalahan server internal' }, { status: 500 });
  }
}
