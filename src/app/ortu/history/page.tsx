'use client';

import React, { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/context/AuthContext';
import { Student, ExamParticipant, TournamentParticipant, BeltExam, Tournament, StudentPhysicalTest } from '@/lib/mockData';
import Navigation from '@/components/Navigation';
import PhysicalProgressChart from '@/components/PhysicalProgressChart';
import PhysicalRadarChart from '@/components/PhysicalRadarChart';
import PhysicalHistoryTable from '@/components/PhysicalHistoryTable';
import { calculatePhysicalAssessment } from '@/lib/physicalScoring';

export default function OrtuHistory() {
  const { user } = useAuth();
  const [students, setStudents] = useState<Student[]>([]);
  const [examParticipants, setExamParticipants] = useState<ExamParticipant[]>([]);
  const [tournamentParticipants, setTournamentParticipants] = useState<TournamentParticipant[]>([]);
  const [exams, setExams] = useState<BeltExam[]>([]);
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [physicalTests, setPhysicalTests] = useState<StudentPhysicalTest[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<{ student_id: string; status: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'ujian' | 'turnamen' | 'fisik'>('ujian');
  const [selectedChildId, setSelectedChildId] = useState<string>('all');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const tabParam = new URLSearchParams(window.location.search).get('tab');
      if (tabParam === 'fisik' || tabParam === 'ujian' || tabParam === 'turnamen') {
        setActiveTab(tabParam);
      }
    }
  }, []);

  useEffect(() => {
    const load = async () => {
      if (!user?.id) {
        setLoading(false);
        return;
      }
      const { data: studentsData } = await supabase.from('students').eq('parent_id', user.id).select();
      const childList = (studentsData || []) as Student[];
      setStudents(childList);
      const childIds = childList.map((s: Student) => s.id);

      if (childIds.length > 0) {
        const [examPRes, tournPRes, physRes, attRes] = await Promise.all([
          supabase.from('exam_participants').select('*').in('student_id', childIds),
          supabase.from('tournament_participants').select('*').in('student_id', childIds),
          supabase.from('student_physical_tests').select('*').in('student_id', childIds).order('test_date', { ascending: false }),
          supabase.from('attendance_students').select('student_id, status').in('student_id', childIds),
        ]);
        setExamParticipants((examPRes.data || []) as ExamParticipant[]);
        setTournamentParticipants((tournPRes.data || []) as TournamentParticipant[]);
        setPhysicalTests((physRes.data || []) as StudentPhysicalTest[]);
        setAttendanceRecords((attRes.data || []) as { student_id: string; status: string }[]);
      } else {
        setExamParticipants([]);
        setTournamentParticipants([]);
        setPhysicalTests([]);
        setAttendanceRecords([]);
      }

      const { data: examsData } = await supabase.from('belt_exams').select();
      if (examsData) setExams(examsData as BeltExam[]);

      const { data: tournsData } = await supabase.from('tournaments').select();
      if (tournsData) setTournaments(tournsData as Tournament[]);

      setLoading(false);
    };
    load();
  }, [user?.id]);

  const getStudentName = (id: string) => students.find((s: Student) => s.id === id)?.full_name || '-';
  const getExamInfo = (id: string) => exams.find((e: BeltExam) => e.id === id);
  const getTournamentInfo = (id: string) => tournaments.find((t: Tournament) => t.id === id);

  const resultBadge = (result: string) => {
    switch (result) {
      case 'lulus': return { background: 'rgba(52,211,153,0.15)', color: '#34d399', border: '1px solid rgba(52,211,153,0.3)' };
      case 'tidak_lulus': return { background: 'rgba(248,113,113,0.15)', color: '#f87171', border: '1px solid rgba(248,113,113,0.3)' };
      case 'pending': return { background: 'rgba(251,191,36,0.15)', color: '#fbbf24', border: '1px solid rgba(251,191,36,0.3)' };
      default: return { background: 'var(--neu-surface-low)', color: 'var(--md-sys-color-on-surface-variant)', border: '1px solid var(--neu-border)' };
    }
  };

  const medalEmoji = (medal: string) => {
    switch (medal) {
      case 'emas': return '🥇';
      case 'perak': return '🥈';
      case 'perunggu': return '🥉';
      default: return '—';
    }
  };

  if (loading) {
    return (
      <Navigation>
        <div className="flex items-center justify-center py-24">
          <div className="w-8 h-8 rounded-full border-2 border-[var(--md-sys-color-primary)] border-t-transparent animate-spin" />
        </div>
      </Navigation>
    );
  }

  return (
    <Navigation>
      <div className="space-y-6">
        {/* Header */}
        <div>
          <h2 className="text-3xl font-bold tracking-tight" style={{ color: 'var(--md-sys-color-on-surface)' }}>
            Riwayat Anak
          </h2>
          <p className="mt-1 text-sm" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
            Histori ujian kenaikan sabuk, turnamen, dan perkembangan tes fisik anak Anda.
          </p>
        </div>

        {/* Belt Progress Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {students.map((student: Student) => (
            <div key={student.id} className="rounded-3xl p-5 flex flex-col gap-3 border border-[var(--neu-border)] transition-all duration-200"
              style={{ background: 'var(--neu-surface)', boxShadow: 'var(--neu-shadow-flat)' }}
              onMouseEnter={e => { e.currentTarget.style.boxShadow = 'var(--neu-shadow-hover)'; e.currentTarget.style.transform = 'translateY(-2px)'; }}
              onMouseLeave={e => { e.currentTarget.style.boxShadow = 'var(--neu-shadow-flat)'; e.currentTarget.style.transform = ''; }}
            >
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-full flex items-center justify-center font-bold text-lg border border-[var(--neu-border)]"
                  style={{ background: 'var(--neu-surface-low)', boxShadow: 'var(--neu-shadow-pressed-sm)', color: 'var(--md-sys-color-primary)' }}>
                  {student.full_name.charAt(0)}
                </div>
                <div>
                  <h3 className="font-semibold text-base" style={{ color: 'var(--md-sys-color-on-surface)' }}>{student.full_name}</h3>
                  <p className="text-xs" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>Status: {student.status === 'active' ? '✅ Aktif' : student.status}</p>
                </div>
              </div>
              <div className="flex items-center gap-2 mt-1 px-3 py-2 rounded-2xl border border-[var(--neu-border)]"
                style={{ background: 'var(--neu-surface-low)', boxShadow: 'var(--neu-shadow-pressed-sm)' }}>
                <span className="text-lg">🥋</span>
                <span className="text-xs font-semibold" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>Tingkat Sabuk Saat Ini:</span>
                <span className="text-xs font-bold" style={{ color: 'var(--md-sys-color-primary)' }}>{student.current_belt}</span>
              </div>
            </div>
          ))}
        </div>

        {/* Child Filter if > 1 child */}
        {students.length > 1 && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setSelectedChildId('all')}
              className="px-4 py-1.5 rounded-full text-xs font-semibold cursor-pointer border border-[var(--neu-border)]"
              style={selectedChildId === 'all' ? { background: 'var(--neu-accent-grad)', color: '#fff' } : { background: 'var(--neu-surface)', color: 'var(--md-sys-color-on-surface-variant)' }}
            >
              Semua Anak
            </button>
            {students.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSelectedChildId(s.id)}
                className="px-4 py-1.5 rounded-full text-xs font-semibold cursor-pointer border border-[var(--neu-border)]"
                style={selectedChildId === s.id ? { background: 'var(--neu-accent-grad)', color: '#fff' } : { background: 'var(--neu-surface)', color: 'var(--md-sys-color-on-surface-variant)' }}
              >
                🥋 {s.full_name}
              </button>
            ))}
          </div>
        )}

        {/* Tab Switcher — Neumorphic Segmented Control */}
        <div
          className="flex flex-wrap p-1.5 rounded-2xl gap-1 border border-[var(--neu-border)] w-fit"
          style={{ background: 'var(--neu-surface-low)', boxShadow: 'var(--neu-shadow-pressed)' }}
        >
          {(['ujian', 'turnamen', 'fisik'] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className="px-5 py-2 rounded-xl text-xs font-semibold transition-all duration-200 cursor-pointer"
              style={
                activeTab === tab
                  ? { background: 'var(--neu-accent-grad)', boxShadow: 'var(--neu-shadow-accent)', color: '#fff' }
                  : { background: 'transparent', color: 'var(--md-sys-color-on-surface-variant)' }
              }
            >
              {tab === 'ujian' ? '🥋 Ujian Sabuk' : tab === 'turnamen' ? '🏆 Turnamen' : '⚡ Tes Fisik'}
            </button>
          ))}
        </div>

        {/* Ujian Tab */}
        {activeTab === 'ujian' && (
          <div className="rounded-3xl overflow-hidden border border-[var(--neu-border)]"
            style={{ background: 'var(--neu-surface)', boxShadow: 'var(--neu-shadow-flat)' }}>
            <div className="px-6 py-4 border-b border-[var(--neu-border)]">
              <h3 className="font-semibold text-base" style={{ color: 'var(--md-sys-color-on-surface)' }}>Histori Ujian Kenaikan Sabuk</h3>
            </div>
            {examParticipants.length === 0 ? (
              <div className="py-16 text-center flex flex-col items-center justify-center gap-2">
                <span className="text-4xl">🥋</span>
                <p className="text-sm" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>Belum ada riwayat ujian</p>
              </div>
            ) : (
              <div className="divide-y" style={{ borderColor: 'var(--neu-border)' }}>
                {examParticipants.filter(ep => selectedChildId === 'all' || ep.student_id === selectedChildId).map((ep: ExamParticipant) => {
                  const exam = getExamInfo(ep.exam_id);
                  const badgeStyle = resultBadge(ep.result);
                  return (
                    <div key={ep.id} className="p-5 transition-all duration-200"
                      onMouseEnter={e => { e.currentTarget.style.background = 'var(--neu-surface-high)'; }}
                      onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}>
                      <div className="flex items-center justify-between mb-3">
                        <div className="flex items-center gap-2">
                          <span className="text-lg">🥋</span>
                          <h3 className="font-semibold text-sm" style={{ color: 'var(--md-sys-color-on-surface)' }}>{getStudentName(ep.student_id)}</h3>
                        </div>
                        <span className="px-3 py-1 rounded-full text-xs font-semibold" style={badgeStyle}>
                          {ep.result === 'lulus' ? 'Lulus' : ep.result === 'tidak_lulus' ? 'Tidak Lulus' : 'Pending'}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-xs" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                        <div><span className="font-medium" style={{ color: 'var(--md-sys-color-on-surface)' }}>Dari:</span> {ep.current_belt}</div>
                        <div><span className="font-medium" style={{ color: 'var(--md-sys-color-on-surface)' }}>Ke:</span> {ep.target_belt}</div>
                        {exam && (
                          <>
                            <div><span className="font-medium" style={{ color: 'var(--md-sys-color-on-surface)' }}>Tanggal:</span> {new Date(exam.exam_date).toLocaleDateString('id-ID')}</div>
                            <div><span className="font-medium" style={{ color: 'var(--md-sys-color-on-surface)' }}>Lokasi:</span> {exam.location}</div>
                          </>
                        )}
                      </div>
                      {ep.score_notes && (
                        <p className="text-xs mt-3 italic" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>&quot;{ep.score_notes}&quot;</p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Turnamen Tab */}
        {activeTab === 'turnamen' && (
          <div className="rounded-3xl overflow-hidden border border-[var(--neu-border)]"
            style={{ background: 'var(--neu-surface)', boxShadow: 'var(--neu-shadow-flat)' }}>
            <div className="px-6 py-4 border-b border-[var(--neu-border)]">
              <h3 className="font-semibold text-base" style={{ color: 'var(--md-sys-color-on-surface)' }}>Pencapaian Turnamen</h3>
            </div>
            {tournamentParticipants.length === 0 ? (
              <div className="py-16 text-center flex flex-col items-center justify-center gap-2">
                <span className="text-4xl">🏆</span>
                <p className="text-sm" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>Belum ada riwayat turnamen</p>
              </div>
            ) : (
              <div className="divide-y" style={{ borderColor: 'var(--neu-border)' }}>
                {tournamentParticipants.filter(tp => selectedChildId === 'all' || tp.student_id === selectedChildId).map((tp: TournamentParticipant) => {
                  const tourn = getTournamentInfo(tp.tournament_id);
                  return (
                    <div key={tp.id} className="p-5 transition-all duration-200"
                      onMouseEnter={e => { e.currentTarget.style.background = 'var(--neu-surface-high)'; }}
                      onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}>
                      <div className="flex items-start justify-between mb-3">
                        <div className="flex items-center gap-3">
                          <span className="text-2xl">{medalEmoji(tp.medal)}</span>
                          <div>
                            <h3 className="font-semibold text-sm" style={{ color: 'var(--md-sys-color-on-surface)' }}>{getStudentName(tp.student_id)}</h3>
                            <p className="text-xs" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>{tourn?.name || '-'}</p>
                          </div>
                        </div>
                        <span className="text-xs font-semibold px-3 py-1 rounded-full capitalize border border-[var(--neu-border)]"
                          style={{ background: 'var(--neu-surface-low)', boxShadow: 'var(--neu-shadow-pressed-sm)', color: 'var(--md-sys-color-on-surface-variant)' }}>
                          {tp.category}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-xs mt-1" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                        {tourn && (
                          <>
                            <div><span className="font-medium" style={{ color: 'var(--md-sys-color-on-surface)' }}>Tanggal:</span> {tourn.tournament_date || tourn.start_date ? new Date(tourn.tournament_date || tourn.start_date || '').toLocaleDateString('id-ID') : '-'}</div>
                            <div><span className="font-medium" style={{ color: 'var(--md-sys-color-on-surface)' }}>Level:</span> <span className="capitalize">{tourn.level || 'lokal'}</span></div>
                          </>
                        )}
                        {tp.weight_class && <div><span className="font-medium" style={{ color: 'var(--md-sys-color-on-surface)' }}>Kelas:</span> {tp.weight_class}</div>}
                        {tp.result && <div><span className="font-medium" style={{ color: 'var(--md-sys-color-on-surface)' }}>Hasil:</span> {tp.result}</div>}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Tes Fisik Tab */}
        {activeTab === 'fisik' && (
          <div className="space-y-6">
            {students
              .filter(s => selectedChildId === 'all' || s.id === selectedChildId)
              .map((child) => {
                const childTests = physicalTests.filter(t => t.student_id === child.id);
                const latestTest = childTests[0] || null;
                const childAtt = attendanceRecords.filter(a => a.student_id === child.id);
                const hadirCount = childAtt.filter(a => a.status === 'hadir').length;
                const attRate = childAtt.length > 0 ? Math.round((hadirCount / childAtt.length) * 100) : 0;

                const assessment = latestTest
                  ? calculatePhysicalAssessment(
                      {
                        push_up_30s: latestTest.push_up_30s,
                        sit_up_30s: latestTest.sit_up_30s,
                        punches_30s: latestTest.punches_30s,
                        kicks_30s: latestTest.kicks_30s,
                        skipping_sec: latestTest.skipping_sec,
                        split_front_cm: latestTest.split_front_cm,
                        split_side_cm: latestTest.split_side_cm,
                      },
                      attRate,
                      child.dob,
                      child.current_belt
                    )
                  : null;

                return (
                  <div
                    key={child.id}
                    className="rounded-3xl overflow-hidden border border-[var(--neu-border)] p-5 sm:p-6 space-y-5"
                    style={{ background: 'var(--neu-surface)', boxShadow: 'var(--neu-shadow-flat)' }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[var(--neu-border)]">
                      <div className="flex items-center gap-3">
                        <div
                          className="w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm border border-[var(--neu-border)]"
                          style={{ background: 'var(--neu-surface-low)', color: 'var(--md-sys-color-primary)' }}
                        >
                          {child.full_name.charAt(0)}
                        </div>
                        <div>
                          <h3 className="font-bold text-base" style={{ color: 'var(--md-sys-color-on-surface)' }}>
                            {child.full_name}
                          </h3>
                          <p className="text-xs" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                            Sabuk {child.current_belt} · {childTests.length} kali tes fisik
                          </p>
                        </div>
                      </div>
                      {assessment && (
                        <span
                          className="px-3 py-1 rounded-full text-xs font-bold"
                          style={
                            assessment.examReadiness.statusColor === 'emerald'
                              ? { background: 'rgba(52,211,153,0.18)', color: '#34d399', border: '1px solid rgba(52,211,153,0.4)' }
                              : assessment.examReadiness.statusColor === 'amber'
                              ? { background: 'rgba(251,191,36,0.18)', color: '#fbbf24', border: '1px solid rgba(251,191,36,0.4)' }
                              : { background: 'rgba(248,113,113,0.18)', color: '#f87171', border: '1px solid rgba(248,113,113,0.4)' }
                          }
                        >
                          {assessment.examReadiness.statusText}
                        </span>
                      )}
                    </div>

                    {childTests.length === 0 ? (
                      <div className="py-10 text-center space-y-2">
                        <span className="text-3xl block">⚡</span>
                        <p className="text-sm font-medium" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                          Belum ada riwayat tes fisik untuk {child.full_name}.
                        </p>
                      </div>
                    ) : (
                      <>
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-center">
                          {assessment && (
                            <div
                              className="flex flex-col items-center justify-center p-4 rounded-2xl border border-[var(--neu-border)]"
                              style={{ background: 'var(--neu-surface-low)' }}
                            >
                              <span className="text-xs font-bold mb-2 opacity-75" style={{ color: 'var(--md-sys-color-on-surface)' }}>
                                Profil 6 Dimensi (Tes Terakhir)
                              </span>
                              <PhysicalRadarChart
                                dimensions={assessment.radarDimensions}
                                showTarget={true}
                                size={280}
                              />
                            </div>
                          )}
                          <div className="flex flex-col">
                            <span className="text-xs font-bold mb-2 opacity-75" style={{ color: 'var(--md-sys-color-on-surface)' }}>
                              Grafik Tren Perkembangan Skor
                            </span>
                            <PhysicalProgressChart
                              records={childTests.map(t => ({
                                id: t.id,
                                test_date: t.test_date,
                                total_score: Number(t.total_score) || 0,
                                grade: t.grade,
                                push_up_30s: t.push_up_30s,
                                sit_up_30s: t.sit_up_30s,
                                punches_30s: t.punches_30s,
                                kicks_30s: t.kicks_30s,
                                skipping_sec: t.skipping_sec,
                                split_front_cm: t.split_front_cm,
                                split_side_cm: t.split_side_cm,
                                notes: t.notes,
                              }))}
                            />
                          </div>
                        </div>

                        <PhysicalHistoryTable
                          title={`Log Riwayat Tes Fisik — ${child.full_name}`}
                          records={childTests.map(t => ({
                            id: t.id,
                            test_date: t.test_date,
                            total_score: Number(t.total_score) || 0,
                            grade: t.grade,
                            push_up_30s: t.push_up_30s,
                            sit_up_30s: t.sit_up_30s,
                            punches_30s: t.punches_30s,
                            kicks_30s: t.kicks_30s,
                            skipping_sec: t.skipping_sec,
                            split_front_cm: t.split_front_cm,
                            split_side_cm: t.split_side_cm,
                            notes: t.notes,
                          }))}
                        />
                      </>
                    )}
                  </div>
                );
              })}
          </div>
        )}
      </div>
    </Navigation>
  );
}
