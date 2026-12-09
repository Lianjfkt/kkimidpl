'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import Navigation from '@/components/Navigation';
import { supabase } from '@/lib/supabaseClient';
import { Student, Registration, Fee, StudentAttendance, BeltExam, Tournament, ClassSession } from '@/lib/mockData';
import { getBeltHex } from '@/lib/constants/belts';

const months = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

function M3Dialog({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(6px)' }} onClick={onClose}>
      <div
        className="w-full max-w-md rounded-3xl animate-fade-in"
        style={{
          background: 'var(--neu-surface-high)',
          padding: '28px',
          boxShadow: 'var(--neu-shadow-flat-lg), 0 20px 48px rgba(0,0,0,0.5)',
          border: '1px solid var(--neu-border)'
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="text-xl font-bold mb-3" style={{ color: 'var(--md-sys-color-on-surface)' }}>{title}</h3>
        {children}
      </div>
    </div>
  );
}

const beltColor = (belt: string) => getBeltHex(belt);

function StatCard({ label, value, sub, color, icon }: {
  label: string; value: string; sub?: string;
  color?: string; icon: React.ReactNode;
}) {
  const [hovered, setHovered] = React.useState(false);
  return (
    <div
      className="rounded-3xl p-5 flex flex-col gap-3 border border-[var(--neu-border)] transition-all duration-200 cursor-default"
      style={{
        background: 'var(--neu-surface)',
        boxShadow: hovered ? 'var(--neu-shadow-hover)' : 'var(--neu-shadow-flat)',
        transform: hovered ? 'translateY(-2px)' : '',
      }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold opacity-75" style={{ color: 'var(--md-sys-color-on-surface)' }}>{label}</span>
        <div className="w-10 h-10 rounded-2xl flex items-center justify-center border border-[var(--neu-border)]"
          style={{ background: 'var(--neu-surface-low)', boxShadow: 'var(--neu-shadow-pressed-sm)' }}>
          {icon}
        </div>
      </div>
      <div>
        <p className="text-2xl font-bold" style={{ color: 'var(--md-sys-color-on-surface)' }}>{value}</p>
        {sub && <p className="text-xs mt-0.5 opacity-60">{sub}</p>}
      </div>
    </div>
  );
}

export default function OwnerDashboard() {
  const [students, setStudents] = useState<Student[]>([]);
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [fees, setFees] = useState<Fee[]>([]);
  const [attendance, setAttendance] = useState<StudentAttendance[]>([]);
  const [upcomingExams, setUpcomingExams] = useState<BeltExam[]>([]);
  const [pastExams, setPastExams] = useState<BeltExam[]>([]);
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [classes, setClasses] = useState<ClassSession[]>([]);
  const [physicalTests, setPhysicalTests] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const now = new Date();
  const currentMonth = now.getMonth() + 1;
  const currentYear = now.getFullYear();
  const today = now.toISOString().split('T')[0];

  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const loadData = async (showLoader = true) => {
    if (showLoader) setLoading(true);
    const [studRes, regRes, feeRes, attRes, examRes, tournRes, classRes, physRes] = await Promise.all([
      supabase.from('students').select('*'),
      supabase.from('registrations').select('*'),
      supabase.from('fees').select('*'),
      supabase.from('attendance_students').select('*'),
      supabase.from('belt_exams').select('*'),
      supabase.from('tournaments').select('*'),
      supabase.from('classes').select('*'),
      supabase.from('student_physical_tests').select('*').order('test_date', { ascending: false }),
    ]);
    if (studRes.data) setStudents(studRes.data);
    if (regRes.data) setRegistrations(regRes.data);
    if (feeRes.data) setFees(feeRes.data);
    if (attRes.data) setAttendance(attRes.data);
    if (examRes.data) {
      setUpcomingExams((examRes.data as BeltExam[]).filter(e => e.exam_date >= today));
      setPastExams((examRes.data as BeltExam[]).filter(e => e.exam_date < today));
    }
    if (tournRes.data) setTournaments(tournRes.data as Tournament[]);
    if (classRes.data) setClasses(classRes.data as ClassSession[]);
    if (physRes.data) setPhysicalTests(physRes.data);
    setLastUpdated(new Date());
    setLoading(false);
  };

  useEffect(() => {
    loadData();

    // Live Real-Time Subscription Supabase
    const channel = supabase
      .channel('owner_realtime')
      .on('postgres_changes', { event: '*', schema: 'public' }, () => {
        loadData(false);
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  const [rejectingReg, setRejectingReg] = useState<Registration | null>(null);

  const handleRejectRegistration = async (reg: Registration) => {
    setRejectingReg(reg);
  };

  const confirmRejectRegistration = async () => {
    if (!rejectingReg) return;
    const { error } = await supabase.from('registrations').eq('id', rejectingReg.id).update({ status: 'ditolak' });
    if (error) {
      alert('Gagal menolak pendaftaran: ' + error.message);
      return;
    }
    setRejectingReg(null);
    loadData(false);
  };

  // ─── Derived stats ─────────────────────────────────────────────────────────
  const activeStudents = students.filter(s => s.status === 'active');
  const pendingRegs = registrations.filter(r => r.status === 'menunggu');

  // Iuran bulan ini
  const thisMonthFees = fees.filter(f => f.period_month === currentMonth && f.period_year === currentYear);
  const thisMonthLunas = thisMonthFees.filter(f => f.status === 'lunas').length;
  const thisMonthBelum = Math.max(0, activeStudents.length > 0 ? activeStudents.length - thisMonthLunas : thisMonthFees.filter(f => f.status !== 'lunas').length);
  const thisMonthIncome = fees.filter(f => f.status === 'lunas' && f.period_month === currentMonth && f.period_year === currentYear).reduce((s, f) => s + Number(f.amount), 0);
  // Total iuran belum lunas (seluruh periode)
  const totalUnpaid = fees.filter(f => f.status !== 'lunas').reduce((s, f) => s + Number(f.amount), 0);

  // Absensi bulan ini breakdown
  const thisMonthAtt = attendance.filter(a => {
    const d = new Date(a.session_date);
    return d.getMonth() + 1 === currentMonth && d.getFullYear() === currentYear;
  });
  const totalAttCount = thisMonthAtt.length || 1;
  const countHadir = thisMonthAtt.filter(a => a.status === 'hadir').length;
  const countIzin = thisMonthAtt.filter(a => a.status === 'izin').length;
  const countSakit = thisMonthAtt.filter(a => a.status === 'sakit').length;
  const countAlpha = thisMonthAtt.filter(a => a.status === 'alpha').length;

  const attendanceRate = thisMonthAtt.length > 0
    ? Math.round((countHadir / thisMonthAtt.length) * 100)
    : 0;

  // Distribusi sabuk
  const beltDist = activeStudents.reduce<Record<string, number>>((acc, s) => {
    const b = s.current_belt || 'Putih';
    acc[b] = (acc[b] || 0) + 1;
    return acc;
  }, {});
  const beltEntries = Object.entries(beltDist).sort((a, b) => b[1] - a[1]);

  // Iuran 6 bulan terakhir
  const last6Months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(currentYear, currentMonth - 1 - (5 - i));
    return { month: d.getMonth() + 1, year: d.getFullYear(), label: months[d.getMonth()].slice(0, 3) };
  });
  const feeChart = last6Months.map(m => ({
    ...m,
    lunas: fees.filter(f => f.period_month === m.month && f.period_year === m.year && f.status === 'lunas').reduce((s, f) => s + Number(f.amount), 0),
  }));
  const feeChartMax = Math.max(...feeChart.map(m => m.lunas), 1);

  // Siswa terbaru
  const recentStudents = [...students].sort((a, b) => new Date(b.join_date).getTime() - new Date(a.join_date).getTime()).slice(0, 5);

  // Iuran belum lunas
  const unpaidFees = fees.filter(f => f.status !== 'lunas').slice(0, 8);

  // Kebugaran Fisik Derived Stats
  const latestPhysicalMap = new Map<string, any>();
  physicalTests.forEach((t) => {
    if (!latestPhysicalMap.has(t.student_id)) {
      latestPhysicalMap.set(t.student_id, t);
    }
  });

  const testedCount = latestPhysicalMap.size;
  const testedList = Array.from(latestPhysicalMap.values());
  const avgPhysicalScore = testedCount > 0
    ? Math.round(testedList.reduce((acc, t) => acc + (t.total_score || 0), 0) / testedCount)
    : 0;

  const physicalGradeCounts = {
    S: testedList.filter(t => t.grade === 'S').length,
    A: testedList.filter(t => t.grade === 'A').length,
    B: testedList.filter(t => t.grade === 'B').length,
    C: testedList.filter(t => t.grade === 'C').length,
    D: testedList.filter(t => t.grade === 'D').length,
  };

  const topPhysicalPerformers = [...testedList]
    .sort((a, b) => (b.total_score || 0) - (a.total_score || 0))
    .slice(0, 4)
    .map(t => {
      const student = students.find(s => s.id === t.student_id);
      return {
        ...t,
        studentName: student?.full_name || 'Siswa',
        currentBelt: student?.current_belt || 'Putih',
      };
    });

  const dayNames = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

  return (
    <Navigation>
      <div className="space-y-6">
        {/* Header with Live Realtime Status */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-3xl font-bold tracking-tight" style={{ color: 'var(--md-sys-color-on-surface)' }}>
                Dashboard Pengurus Dojo
              </h2>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold"
                style={{ background: 'rgba(52, 211, 153, 0.15)', color: '#34d399' }}>
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                Real-Time Live
              </span>
            </div>
            <p className="mt-1 text-sm flex items-center gap-2" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
              <span>{months[currentMonth - 1]} {currentYear} · Dojo KKI DPL Manager</span>
              {lastUpdated && (
                <span className="text-xs opacity-75">
                  (Diperbarui: {lastUpdated.toLocaleTimeString('id-ID')})
                </span>
              )}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => loadData()} className="apple-btn-secondary px-3 py-2 text-xs font-medium flex items-center gap-1.5 cursor-pointer rounded-2xl">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg>
              Refresh Data
            </button>
            <Link href="/owner/physical-tests" className="apple-btn-secondary px-3 py-2 text-sm font-medium rounded-2xl flex items-center gap-1.5" title="Buka Penilaian & Leaderboard Tes Fisik">
              <svg className="w-4 h-4 text-amber-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
              Tes Fisik
            </Link>
            <Link href="/owner/students" className="apple-btn-secondary px-4 py-2 text-sm font-medium rounded-2xl">
              + Tambah Siswa
            </Link>
            <Link href="/owner/finance" className="apple-btn px-4 py-2 text-sm font-medium rounded-2xl">
              Keuangan
            </Link>
          </div>
        </div>

        {/* KPI Cards Row 1 */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            label="Siswa Aktif"
            value={loading ? '—' : String(activeStudents.length)}
            sub="terdaftar & aktif berlatih"
            icon={<svg className="w-5 h-5" style={{ color: 'var(--md-sys-color-primary)' }} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.75"><path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0" /></svg>}
          />
          <StatCard
            label="Kehadiran Bulan Ini"
            value={loading ? '—' : `${attendanceRate}%`}
            sub={`${thisMonthAtt.filter(a => a.status === 'hadir').length} dari ${thisMonthAtt.length} sesi`}
            icon={<svg className="w-5 h-5" style={{ color: 'var(--md-sys-color-primary)' }} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.75"><path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>}
          />
          <StatCard
            label="Pemasukan Bulan Ini"
            value={loading ? '—' : `Rp ${thisMonthIncome.toLocaleString('id-ID')}`}
            sub={`${thisMonthLunas} siswa lunas`}
            icon={<svg className="w-5 h-5" style={{ color: 'var(--md-sys-color-primary)' }} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.75"><path strokeLinecap="round" strokeLinejoin="round" d="M7 11l5-5m0 0l5 5m-5-5v12" /></svg>}
          />
          <StatCard
            label="Tunggakan Iuran"
            value={loading ? '—' : `Rp ${totalUnpaid.toLocaleString('id-ID')}`}
            sub={`${fees.filter(f => f.status !== 'lunas').length} tagihan belum lunas`}
            icon={<svg className="w-5 h-5" style={{ color: 'var(--md-sys-color-error)' }} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.75"><path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>}
          />
        </div>

        {/* Main content: 2 columns */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

          {/* Left: Grafik iuran 6 bulan + Jadwal kelas */}
          <div className="lg:col-span-2 space-y-6">

            {/* 2 Chart Column */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Iuran chart */}
              <div className="rounded-3xl p-5 border border-[var(--neu-border)]"
                style={{ background: 'var(--neu-surface)', boxShadow: 'var(--neu-shadow-flat)' }}>
                <div className="flex items-center justify-between mb-4">
                  <h3 className="font-semibold text-sm" style={{ color: 'var(--md-sys-color-on-surface)' }}>
                    Pemasukan Iuran (6 Bln Terakhir)
                  </h3>
                </div>
                {loading ? (
                  <div className="h-32 rounded-2xl animate-pulse" style={{ background: 'var(--neu-surface-low)', boxShadow: 'var(--neu-shadow-pressed-sm)' }} />
                ) : (
                  <>
                    <div className="flex items-end gap-2 h-28">
                      {feeChart.map((m, i) => (
                        <div key={i} className="flex-1 flex flex-col items-center gap-1">
                          <p className="text-[8px] font-semibold" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                            {m.lunas > 0 ? `${(m.lunas / 1000).toFixed(0)}k` : ''}
                          </p>
                          <div className="w-full rounded-t-sm transition-all duration-700"
                            style={{
                              height: `${(m.lunas / feeChartMax) * 100}%`,
                              minHeight: m.lunas > 0 ? '6px' : '2px',
                              background: m.month === currentMonth && m.year === currentYear
                                ? 'var(--neu-accent-grad)'
                                : 'var(--neu-surface-high)',
                              border: m.month === currentMonth && m.year === currentYear
                                ? 'none'
                                : '1px solid var(--neu-border)',
                            }} />
                          <span className="text-[9px]" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>{m.label}</span>
                        </div>
                      ))}
                    </div>
                    <p className="text-[10px] mt-2" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                      Terkumpul: <strong style={{ color: 'var(--md-sys-color-on-surface)' }}>Rp {fees.filter(f => f.status === 'lunas').reduce((s, f) => s + Number(f.amount), 0).toLocaleString('id-ID')}</strong>
                    </p>
                  </>
                )}
              </div>

              {/* Tren Pendaftaran Siswa Baru */}
              <div className="rounded-3xl p-5 border border-[var(--neu-border)]"
                style={{ background: 'var(--neu-surface)', boxShadow: 'var(--neu-shadow-flat)' }}>
                <div className="flex items-center justify-between mb-4">
                  <h3 className="font-semibold text-sm" style={{ color: 'var(--md-sys-color-on-surface)' }}>
                    Pendaftaran Siswa Baru (6 Bln Terakhir)
                  </h3>
                </div>
                {loading ? (
                  <div className="h-32 rounded-2xl animate-pulse" style={{ background: 'var(--neu-surface-low)', boxShadow: 'var(--neu-shadow-pressed-sm)' }} />
                ) : (
                  <>
                    <div className="flex items-end gap-2 h-28">
                      {last6Months.map((m, i) => {
                        const count = students.filter(s => {
                          const d = new Date(s.join_date);
                          return d.getMonth() + 1 === m.month && d.getFullYear() === m.year;
                        }).length;
                        const maxCount = Math.max(...last6Months.map(lm => students.filter(s => {
                          const d = new Date(s.join_date);
                          return d.getMonth() + 1 === lm.month && d.getFullYear() === lm.year;
                        }).length), 1);
                        return (
                          <div key={i} className="flex-1 flex flex-col items-center gap-1">
                            <p className="text-[8px] font-semibold" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                              {count > 0 ? `${count} org` : ''}
                            </p>
                            <div className="w-full rounded-t-sm transition-all duration-700"
                              style={{
                                height: `${(count / maxCount) * 100}%`,
                                minHeight: count > 0 ? '6px' : '2px',
                                background: m.month === currentMonth && m.year === currentYear
                                  ? 'var(--neu-accent-grad)'
                                  : 'var(--neu-surface-high)',
                                border: m.month === currentMonth && m.year === currentYear
                                  ? 'none'
                                  : '1px solid var(--neu-border)',
                              }} />
                            <span className="text-[9px]" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>{m.label}</span>
                          </div>
                        );
                      })}
                    </div>
                    <p className="text-[10px] mt-2" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                      Total siswa aktif saat ini: <strong style={{ color: 'var(--md-sys-color-on-surface)' }}>{activeStudents.length} siswa</strong>
                    </p>
                  </>
                )}
              </div>
            </div>

            {/* Kartu Analisis Status Kebugaran Fisik Atlet Dojo */}
            <div className="rounded-3xl p-6 border border-[var(--neu-border)]"
              style={{ background: 'var(--neu-surface)', boxShadow: 'var(--neu-shadow-flat)' }}>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-pulse" />
                    <h3 className="font-bold text-base" style={{ color: 'var(--md-sys-color-on-surface)' }}>
                      Evaluasi Kebugaran Fisik Atlet (Physical Fitness Index)
                    </h3>
                  </div>
                  <p className="text-xs mt-1" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                    Berdasarkan 7 parameter tes fisik (Push Up, Sit Up, Pukulan, Tendangan, Skipping, Split Depan & Samping) + Kedisiplinan
                  </p>
                </div>
                <Link
                  href="/owner/physical-tests"
                  className="apple-btn px-4 py-2 text-xs font-bold rounded-2xl flex items-center justify-center gap-1.5 shrink-0"
                >
                  <svg className="w-3.5 h-3.5 text-amber-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
                  Buka Asisten Mat & Leaderboard →
                </Link>
              </div>

              {loading ? (
                <div className="h-28 rounded-2xl animate-pulse" style={{ background: 'var(--neu-surface-low)' }} />
              ) : testedCount === 0 ? (
                <div className="p-6 text-center rounded-2xl border border-dashed border-[var(--neu-border)]" style={{ background: 'var(--neu-surface-low)' }}>
                  <p className="text-sm font-semibold" style={{ color: 'var(--md-sys-color-on-surface)' }}>Belum ada data tes fisik yang direkam.</p>
                  <p className="text-xs mt-1" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>Pelatih atau Pengurus dapat memulai input tes fisik melalui Asisten Mat.</p>
                  <Link href="/owner/physical-tests" className="inline-flex items-center gap-1.5 mt-3 apple-btn-secondary px-3 py-1.5 text-xs font-bold rounded-xl">
                    + Mulai Tes Fisik Pertama
                  </Link>
                </div>
              ) : (
                <div className="space-y-5">
                  {/* Top Stats Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-3.5 rounded-2xl border border-[var(--neu-border)]" style={{ background: 'var(--neu-surface-low)' }}>
                      <p className="text-[10px] uppercase font-bold tracking-wider" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>Cakupan Tes</p>
                      <p className="text-xl font-bold mt-1" style={{ color: 'var(--md-sys-color-on-surface)' }}>
                        {testedCount} <span className="text-xs font-normal opacity-70">/ {activeStudents.length} Atlet</span>
                      </p>
                      <div className="w-full bg-white/10 h-1.5 rounded-full mt-2 overflow-hidden">
                        <div
                          className="h-full bg-emerald-400 rounded-full"
                          style={{ width: `${Math.min(100, Math.round((testedCount / (activeStudents.length || 1)) * 100))}%` }}
                        />
                      </div>
                    </div>

                    <div className="p-3.5 rounded-2xl border border-[var(--neu-border)]" style={{ background: 'var(--neu-surface-low)' }}>
                      <p className="text-[10px] uppercase font-bold tracking-wider" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>Rata-rata Skor</p>
                      <div className="flex items-baseline gap-2 mt-1">
                        <span className="text-xl font-bold text-amber-400">{avgPhysicalScore}</span>
                        <span className="text-xs font-bold px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-300">
                          {avgPhysicalScore >= 90 ? 'Grade S' : avgPhysicalScore >= 80 ? 'Grade A' : avgPhysicalScore >= 70 ? 'Grade B' : 'Grade C'}
                        </span>
                      </div>
                      <p className="text-[10px] mt-2 opacity-70" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>Skala standar dojo 0-100</p>
                    </div>

                    <div className="p-3.5 rounded-2xl border border-[var(--neu-border)] col-span-2" style={{ background: 'var(--neu-surface-low)' }}>
                      <p className="text-[10px] uppercase font-bold tracking-wider mb-2" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>Sebaran Grade Kebugaran</p>
                      <div className="flex items-center gap-2">
                        {[
                          { g: 'S', color: '#10b981', count: physicalGradeCounts.S, desc: 'Istimewa' },
                          { g: 'A', color: '#3b82f6', count: physicalGradeCounts.A, desc: 'Sangat Baik' },
                          { g: 'B', color: '#f59e0b', count: physicalGradeCounts.B, desc: 'Baik' },
                          { g: 'C', color: '#f97316', count: physicalGradeCounts.C, desc: 'Cukup' },
                          { g: 'D', color: '#ef4444', count: physicalGradeCounts.D, desc: 'Perlu Latihan' },
                        ].map((item) => (
                          <div key={item.g} className="flex-1 text-center py-1 rounded-xl" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid var(--neu-border)' }} title={`${item.desc}: ${item.count} siswa`}>
                            <span className="text-xs font-black block" style={{ color: item.color }}>{item.g}</span>
                            <span className="text-[11px] font-bold" style={{ color: 'var(--md-sys-color-on-surface)' }}>{item.count}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Top Performers Preview */}
                  {topPhysicalPerformers.length > 0 && (
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wider mb-2.5" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                        Top Performer Fisik Terkini
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {topPhysicalPerformers.map((tp, idx) => (
                          <Link
                            key={tp.id}
                            href={`/owner/students/${tp.student_id}`}
                            className="flex items-center justify-between p-2.5 rounded-2xl border border-[var(--neu-border)] transition-all hover:scale-[1.01]"
                            style={{ background: 'var(--neu-surface-low)' }}
                          >
                            <div className="flex items-center gap-2.5 overflow-hidden">
                              <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-black shrink-0 ${idx === 0 ? 'bg-amber-400 text-black' : idx === 1 ? 'bg-slate-300 text-black' : idx === 2 ? 'bg-amber-700 text-white' : 'bg-white/10 text-white'}`}>
                                {idx + 1}
                              </span>
                              <div className="truncate">
                                <p className="text-xs font-bold truncate" style={{ color: 'var(--md-sys-color-on-surface)' }}>
                                  {tp.studentName}
                                </p>
                                <p className="text-[10px] opacity-70" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                                  Sabuk {tp.currentBelt} · {tp.test_date}
                                </p>
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <span className="text-xs font-extrabold text-amber-400">
                                {tp.total_score} pts
                              </span>
                              <span className="text-[10px] font-bold ml-1.5 px-1.5 py-0.5 rounded bg-black/30 text-white border border-white/10">
                                {tp.grade}
                              </span>
                            </div>
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Status iuran bulan ini */}
            <div className="rounded-3xl p-6 border border-[var(--neu-border)]"
              style={{ background: 'var(--neu-surface)', boxShadow: 'var(--neu-shadow-flat)' }}>
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-semibold text-base" style={{ color: 'var(--md-sys-color-on-surface)' }}>
                  Status Iuran — {months[currentMonth - 1]} {currentYear}
                </h3>
                <Link href="/owner/finance" className="apple-btn-secondary px-3 py-1.5 text-xs font-medium rounded-2xl">Kelola</Link>
              </div>
              {loading ? (
                <div className="space-y-2">{[1,2,3].map(i => <div key={i} className="h-10 animate-pulse rounded-2xl" style={{ background: 'var(--neu-surface-low)', boxShadow: 'var(--neu-shadow-pressed-sm)' }} />)}</div>
              ) : thisMonthFees.length === 0 ? (
                <p className="text-sm py-4 text-center" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                  Belum ada tagihan untuk bulan ini. <Link href="/owner/finance" className="underline" style={{ color: 'var(--md-sys-color-primary)' }}>Generate sekarang</Link>
                </p>
              ) : (
                <>
                  {/* Progress bar */}
                  <div className="mb-4">
                    <div className="flex justify-between text-xs mb-1.5" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                      <span>{thisMonthLunas} Lunas</span>
                      <span>{thisMonthBelum} Belum Lunas</span>
                    </div>
                    <div className="h-2 rounded-full" style={{ background: 'var(--neu-surface-low)', boxShadow: 'var(--neu-shadow-pressed-sm)' }}>
                      <div className="h-2 rounded-full transition-all duration-700"
                        style={{ width: `${(thisMonthLunas + thisMonthBelum) > 0 ? Math.round((thisMonthLunas / (thisMonthLunas + thisMonthBelum)) * 100) : 0}%`, background: 'var(--neu-accent-grad)' }} />
                    </div>
                  </div>
                  {/* Unpaid list */}
                  {unpaidFees.length > 0 ? (
                    <div className="divide-y" style={{ borderColor: 'var(--neu-border)' }}>
                      {unpaidFees.map(fee => {
                        const s = students.find(s => s.id === fee.student_id);
                        return (
                          <div key={fee.id} className="py-2.5 flex items-center justify-between gap-3">
                            <div>
                              <p className="text-sm font-medium" style={{ color: 'var(--md-sys-color-on-surface)' }}>{s?.full_name || '—'}</p>
                              <p className="text-xs" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                                {months[(fee.period_month || 1) - 1]} {fee.period_year} · Rp {Number(fee.amount).toLocaleString('id-ID')}
                              </p>
                            </div>
                            <span className="text-[10px] font-semibold px-2.5 py-1 rounded-full flex-shrink-0"
                              style={{ background: 'var(--neu-surface-low)', boxShadow: 'var(--neu-shadow-pressed-sm)', border: '1px solid var(--md-sys-color-error)', color: 'var(--md-sys-color-error)' }}>
                              Belum Lunas
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 py-2">
                      <svg className="w-5 h-5" style={{ color: 'var(--md-sys-color-primary)' }} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                      <p className="text-sm font-medium" style={{ color: 'var(--md-sys-color-on-surface)' }}>Semua iuran bulan ini sudah lunas!</p>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Right column */}
          <div className="space-y-6">

            {/* Distribusi Sabuk */}
            <div className="rounded-3xl p-5 border border-[var(--neu-border)]"
              style={{ background: 'var(--neu-surface)', boxShadow: 'var(--neu-shadow-flat)' }}>
              <h3 className="font-semibold text-base mb-4" style={{ color: 'var(--md-sys-color-on-surface)' }}>
                Distribusi Sabuk
              </h3>
              {loading ? (
                <div className="space-y-2">{[1,2,3].map(i => <div key={i} className="h-6 animate-pulse rounded-xl" style={{ background: 'var(--neu-surface-low)', boxShadow: 'var(--neu-shadow-pressed-sm)' }} />)}</div>
              ) : (
                <div className="space-y-2">
                  {beltEntries.map(([belt, count]) => (
                    <div key={belt} className="flex items-center gap-2">
                      <div className="w-3 h-3 rounded-full flex-shrink-0 border border-white/20" style={{ background: beltColor(belt) }} />
                      <div className="flex-1 flex items-center justify-between gap-2">
                        <span className="text-xs" style={{ color: 'var(--md-sys-color-on-surface)' }}>{belt}</span>
                        <div className="flex items-center gap-1.5">
                          <div className="w-16 h-1.5 rounded-full" style={{ background: 'var(--neu-surface-low)', boxShadow: 'var(--neu-shadow-pressed-sm)' }}>
                            <div className="h-1.5 rounded-full" style={{ width: `${(count / activeStudents.length) * 100}%`, background: beltColor(belt) }} />
                          </div>
                          <span className="text-xs font-semibold w-3" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>{count}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Jadwal Kelas */}
            <div className="rounded-3xl p-5 border border-[var(--neu-border)]"
              style={{ background: 'var(--neu-surface)', boxShadow: 'var(--neu-shadow-flat)' }}>
              <h3 className="font-semibold text-base mb-4" style={{ color: 'var(--md-sys-color-on-surface)' }}>
                Jadwal Latihan
              </h3>
              <div className="space-y-3">
                {classes.map(cls => (
                  <div key={cls.id} className="flex items-start gap-3 p-3 rounded-2xl"
                    style={{ background: 'var(--neu-surface-low)', boxShadow: 'var(--neu-shadow-pressed-sm)', border: '1px solid var(--neu-border)' }}>
                    <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 text-xs font-bold border border-[var(--neu-border)]"
                      style={{ background: 'var(--neu-surface-low)', boxShadow: 'var(--neu-shadow-pressed-sm)', color: 'var(--md-sys-color-primary)' }}>
                      {dayNames[cls.day_of_week]?.slice(0, 3)}
                    </div>
                    <div>
                      <p className="text-sm font-medium" style={{ color: 'var(--md-sys-color-on-surface)' }}>{cls.name}</p>
                      <p className="text-xs" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                        {cls.time_start} – {cls.time_end}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Menu Cepat */}
            <div className="rounded-3xl p-5 border border-[var(--neu-border)]"
              style={{ background: 'var(--neu-surface)', boxShadow: 'var(--neu-shadow-flat)' }}>
              <h3 className="font-semibold text-base mb-3" style={{ color: 'var(--md-sys-color-on-surface)' }}>Menu Cepat</h3>
              <div className="space-y-1">
                {[
                  { href: '/owner/students', label: 'Kelola Siswa' },
                  { href: '/owner/physical-tests', label: '⚡ Tes Fisik & Leaderboard' },
                  { href: '/owner/attendance', label: 'Monitor Absensi' },
                  { href: '/owner/finance', label: 'Tagih Iuran Bulanan' },
                  { href: '/owner/exams', label: 'Ujian Kenaikan Sabuk' },
                  { href: '/owner/tournaments', label: 'Turnamen' },
                  { href: '/owner/import', label: 'Import Data Siswa' },
                ].map(({ href, label }) => (
                  <Link key={href} href={href}
                    className="flex items-center justify-between rounded-2xl px-3 py-2.5 border border-[var(--neu-border)] transition-all duration-200"
                    style={{ color: 'var(--md-sys-color-on-surface)' }}
                    onMouseEnter={e => { e.currentTarget.style.background = 'var(--neu-surface-high)'; e.currentTarget.style.boxShadow = 'var(--neu-shadow-flat-sm)'; }}
                    onMouseLeave={e => { e.currentTarget.style.background = ''; e.currentTarget.style.boxShadow = ''; }}>
                    <span className="text-sm">{label}</span>
                    <svg className="w-4 h-4" style={{ color: 'var(--md-sys-color-on-surface-variant)' }} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.75">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                    </svg>
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Siswa Terbaru */}
        <div className="rounded-3xl overflow-hidden border border-[var(--neu-border)]"
          style={{ background: 'var(--neu-surface)', boxShadow: 'var(--neu-shadow-flat)' }}>
          <div className="flex items-center justify-between px-6 py-4" style={{ borderBottom: '1px solid var(--neu-border)' }}>
            <h3 className="font-semibold text-base" style={{ color: 'var(--md-sys-color-on-surface)' }}>Siswa Terdaftar Terbaru</h3>
            <Link href="/owner/students" className="text-xs font-medium" style={{ color: 'var(--md-sys-color-primary)' }}>
              Lihat Semua ({activeStudents.length}) →
            </Link>
          </div>
          {loading ? (
            <div className="p-6 space-y-3">{[1,2,3].map(i => <div key={i} className="h-12 animate-pulse rounded-2xl" style={{ background: 'var(--neu-surface-low)', boxShadow: 'var(--neu-shadow-pressed-sm)' }} />)}</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr style={{ background: 'var(--neu-surface-low)', boxShadow: 'var(--neu-shadow-pressed-sm)' }}>
                    {['Nama Siswa', 'Tgl Lahir', 'Sabuk', 'Spesialis', 'Wali', 'Bergabung'].map((h) => (
                      <th key={h} className="px-5 py-3 text-xs font-semibold uppercase tracking-wider text-left"
                        style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {recentStudents.map((s, idx) => (
                    <tr key={s.id}
                      style={{ borderBottom: idx < recentStudents.length - 1 ? '1px solid var(--neu-border)' : 'none' }}
                      onMouseEnter={e => { e.currentTarget.style.background = 'var(--neu-surface-high)'; }}
                      onMouseLeave={e => { e.currentTarget.style.background = ''; }}>
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0"
                            style={{ background: 'var(--neu-surface-low)', boxShadow: 'var(--neu-shadow-pressed-sm)', color: 'var(--md-sys-color-primary)' }}>
                            {s.full_name.charAt(0)}
                          </div>
                          <span className="text-sm font-medium" style={{ color: 'var(--md-sys-color-on-surface)' }}>{s.full_name}</span>
                        </div>
                      </td>
                      <td className="px-5 py-3 text-sm" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                        {s.dob ? new Date(s.dob).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}
                      </td>
                      <td className="px-5 py-3">
                        <span className="flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-full border border-white/20 flex-shrink-0" style={{ background: beltColor(s.current_belt) }} />
                          <span className="text-xs" style={{ color: 'var(--md-sys-color-on-surface)' }}>{s.current_belt}</span>
                        </span>
                      </td>
                      <td className="px-5 py-3 text-xs" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>{(s as any).specialization || '—'}</td>
                      <td className="px-5 py-3 text-xs" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>{(s as any).parent_name || s.phone || '—'}</td>
                      <td className="px-5 py-3 text-xs" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                        {s.join_date ? new Date(s.join_date).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Events: Ujian & Turnamen */}
        {!loading && (upcomingExams.length > 0 || pastExams.length > 0 || tournaments.length > 0) && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Ujian Sabuk */}
            {(upcomingExams.length > 0 || pastExams.length > 0) && (
              <div className="rounded-3xl p-5 border border-[var(--neu-border)]"
                style={{ background: 'var(--neu-surface)', boxShadow: 'var(--neu-shadow-flat)' }}>
                <div className="flex items-center justify-between mb-4">
                  <h3 className="font-semibold text-base" style={{ color: 'var(--md-sys-color-on-surface)' }}>Ujian Kenaikan Sabuk</h3>
                  <Link href="/owner/exams" className="text-xs font-medium" style={{ color: 'var(--md-sys-color-primary)' }}>Semua →</Link>
                </div>
                <div className="space-y-3">
                  {[...upcomingExams, ...pastExams].slice(0, 3).map(exam => (
                    <div key={exam.id} className="flex items-center gap-3 p-3 rounded-2xl"
                      style={{ background: 'var(--neu-surface-low)', boxShadow: 'var(--neu-shadow-pressed-sm)', border: '1px solid var(--neu-border)' }}>
                      <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 border border-[var(--neu-border)]"
                        style={{ background: 'var(--neu-surface-low)', boxShadow: 'var(--neu-shadow-pressed-sm)' }}>
                        <svg className="w-5 h-5" style={{ color: 'var(--md-sys-color-primary)' }} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.75">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4M7.835 4.697a3.42 3.42 0 001.946-.806 3.42 3.42 0 014.438 0 3.42 3.42 0 001.946.806 3.42 3.42 0 013.138 3.138 3.42 3.42 0 00.806 1.946 3.42 3.42 0 010 4.438 3.42 3.42 0 00-.806 1.946 3.42 3.42 0 01-3.138 3.138 3.42 3.42 0 00-1.946.806 3.42 3.42 0 01-4.438 0 3.42 3.42 0 00-1.946-.806 3.42 3.42 0 01-3.138-3.138 3.42 3.42 0 00-.806-1.946 3.42 3.42 0 010-4.438 3.42 3.42 0 00.806-1.946 3.42 3.42 0 013.138-3.138z" />
                        </svg>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-sm truncate" style={{ color: 'var(--md-sys-color-on-surface)' }}>{exam.location}</p>
                        <p className="text-xs" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                          {new Date(exam.exam_date).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}
                        </p>
                      </div>
                      <span className="text-[10px] px-2 py-0.5 rounded-full font-semibold flex-shrink-0 border border-[var(--neu-border)]"
                        style={{ background: 'var(--neu-surface)', color: 'var(--md-sys-color-on-surface-variant)' }}>
                        {exam.status === 'selesai' ? 'Selesai' : 'Terjadwal'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Turnamen */}
            {tournaments.length > 0 && (
              <div className="rounded-3xl p-5 border border-[var(--neu-border)]"
                style={{ background: 'var(--neu-surface)', boxShadow: 'var(--neu-shadow-flat)' }}>
                <div className="flex items-center justify-between mb-4">
                  <h3 className="font-semibold text-base" style={{ color: 'var(--md-sys-color-on-surface)' }}>Turnamen / Kejuaraan</h3>
                  <Link href="/owner/tournaments" className="text-xs font-medium" style={{ color: 'var(--md-sys-color-primary)' }}>Semua →</Link>
                </div>
                <div className="space-y-3">
                  {tournaments.slice(0, 3).map(t => (
                    <div key={t.id} className="flex items-center gap-3 p-3 rounded-2xl"
                      style={{ background: 'var(--neu-surface-low)', boxShadow: 'var(--neu-shadow-pressed-sm)', border: '1px solid var(--neu-border)' }}>
                      <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 border border-[var(--neu-border)]"
                        style={{ background: 'var(--neu-surface-low)', boxShadow: 'var(--neu-shadow-pressed-sm)' }}>
                        <svg className="w-5 h-5" style={{ color: 'var(--md-sys-color-primary)' }} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.75">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z" />
                        </svg>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-sm truncate" style={{ color: 'var(--md-sys-color-on-surface)' }}>{t.name}</p>
                        <p className="text-xs" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                          {t.tournament_date || t.start_date ? new Date(t.tournament_date || t.start_date || '').toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : '-'} · {t.location}
                        </p>
                      </div>
                      <span className="text-[10px] px-2 py-0.5 rounded-full font-semibold capitalize flex-shrink-0 border border-[var(--neu-border)]"
                        style={{ background: 'var(--neu-surface)', color: 'var(--md-sys-color-on-surface-variant)' }}>
                        {t.level || 'lokal'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Pendaftaran menunggu */}
        {!loading && pendingRegs.length > 0 && (
          <div className="rounded-3xl p-6"
            style={{ background: 'var(--neu-surface)', border: '1.5px solid var(--md-sys-color-error)', boxShadow: 'var(--neu-shadow-flat), 0 0 20px rgba(255,82,82,0.15)' }}>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="font-semibold text-base" style={{ color: 'var(--md-sys-color-on-surface)' }}>
                  {pendingRegs.length} Pendaftaran Menunggu Persetujuan
                </h3>
                <p className="text-xs mt-0.5" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>Segera tinjau dan proses pendaftaran calon siswa baru</p>
              </div>
              <Link href="/owner/registrations" className="apple-btn px-4 py-2 text-sm font-medium rounded-2xl">Tinjau</Link>
            </div>
            <div className="space-y-2">
              {pendingRegs.slice(0, 3).map(reg => (
                <div key={reg.id} className="flex items-center justify-between gap-3 px-4 py-3 rounded-2xl"
                  style={{ background: 'var(--neu-surface-low)', boxShadow: 'var(--neu-shadow-pressed-sm)' }}>
                  <div>
                    <p className="text-sm font-semibold" style={{ color: 'var(--md-sys-color-on-surface)' }}>{reg.full_name}</p>
                    <p className="text-xs" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>Ortu: {reg.parent_name}{reg.parent_job ? ` (${reg.parent_job})` : ''} · {reg.parent_phone}</p>
                  </div>
                  <div className="flex gap-1.5">
                    <Link href={`/owner/registrations?approve=${reg.id}`} className="apple-btn-secondary px-3 py-1 text-xs font-semibold rounded-xl">Setujui</Link>
                    <button onClick={() => handleRejectRegistration(reg)} className="apple-btn px-3 py-1 text-xs font-semibold rounded-xl cursor-pointer">Tolak</button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <M3Dialog open={rejectingReg !== null} onClose={() => setRejectingReg(null)} title="Konfirmasi Penolakan">
        <p className="text-sm mb-4" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
          Apakah Anda yakin ingin menolak pendaftaran calon siswa <strong>{rejectingReg?.full_name}</strong>? Tindakan ini tidak dapat dibatalkan.
        </p>
        <div className="flex justify-end space-x-2">
          <button type="button" onClick={() => setRejectingReg(null)} className="apple-btn-secondary text-sm px-4 py-2 rounded-2xl cursor-pointer">Batal</button>
          <button type="button" onClick={confirmRejectRegistration} className="apple-btn text-sm px-4 py-2 rounded-2xl cursor-pointer">Tolak Pendaftaran</button>
        </div>
      </M3Dialog>
    </Navigation>
  );
}
