'use client';

import React, { useMemo } from 'react';
import { PhysicalTestRecordItem } from '@/components/PhysicalProgressChart';

export interface PhysicalHistoryTableProps {
  records: PhysicalTestRecordItem[];
  title?: string;
  emptyMessage?: string;
  compact?: boolean;
  className?: string;
}

const getGradeBadgeStyle = (grade?: string): React.CSSProperties => {
  switch (grade?.toUpperCase()) {
    case 'S':
      return { background: 'rgba(251,191,36,0.18)', color: '#fbbf24', border: '1px solid rgba(251,191,36,0.4)' };
    case 'A':
      return { background: 'rgba(52,211,153,0.18)', color: '#34d399', border: '1px solid rgba(52,211,153,0.4)' };
    case 'B':
      return { background: 'rgba(96,165,250,0.18)', color: '#60a5fa', border: '1px solid rgba(96,165,250,0.4)' };
    case 'C':
      return { background: 'rgba(251,146,60,0.18)', color: '#fb923c', border: '1px solid rgba(251,146,60,0.4)' };
    default:
      return { background: 'rgba(248,113,113,0.18)', color: '#f87171', border: '1px solid rgba(248,113,113,0.4)' };
  }
};

const formatDate = (dateStr: string) => {
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
};

/**
 * Reusable chronological physical test history table with progress summary & score deltas.
 */
export default function PhysicalHistoryTable({
  records = [],
  title = 'Riwayat Tes Fisik',
  emptyMessage = 'Belum ada riwayat tes fisik yang tercatat.',
  compact = false,
  className = '',
}: PhysicalHistoryTableProps) {
  // Sort ascending first to compute deltas accurately, then reverse for newest-first display
  const { descRecords, summary } = useMemo(() => {
    if (!records || records.length === 0) {
      return { descRecords: [], summary: null };
    }

    const asc = [...records].sort(
      (a, b) => new Date(a.test_date).getTime() - new Date(b.test_date).getTime()
    );

    const withDelta = asc.map((rec, idx) => {
      const prev = idx > 0 ? asc[idx - 1] : null;
      const delta = prev !== null ? Number((rec.total_score - prev.total_score).toFixed(1)) : null;
      return { ...rec, delta };
    });

    const latest = withDelta[withDelta.length - 1];
    const first = withDelta[0];
    const highest = Math.max(...asc.map(r => Number(r.total_score) || 0));
    const overallDelta =
      withDelta.length > 1 ? Number((latest.total_score - first.total_score).toFixed(1)) : null;

    return {
      descRecords: [...withDelta].reverse(),
      summary: {
        totalTests: asc.length,
        latestScore: latest.total_score,
        latestGrade: latest.grade,
        latestDelta: latest.delta,
        overallDelta,
        highestScore: highest,
      },
    };
  }, [records]);

  if (!records || records.length === 0) {
    return (
      <div
        className={`rounded-2xl p-6 text-center border border-[var(--neu-border)] ${className}`}
        style={{ background: 'var(--neu-surface-low)' }}
      >
        <p className="text-xs font-medium" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
          {emptyMessage}
        </p>
      </div>
    );
  }

  return (
    <div className={`space-y-4 ${className}`}>
      {/* Progress Summary Pills */}
      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div
            className="p-3 rounded-2xl border border-[var(--neu-border)]"
            style={{ background: 'var(--neu-surface-low)' }}
          >
            <span className="block text-[10px] uppercase tracking-wider opacity-60" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
              Total Tes
            </span>
            <span className="text-base font-extrabold mt-0.5 block" style={{ color: 'var(--md-sys-color-on-surface)' }}>
              {summary.totalTests}x Tes
            </span>
          </div>

          <div
            className="p-3 rounded-2xl border border-[var(--neu-border)]"
            style={{ background: 'var(--neu-surface-low)' }}
          >
            <span className="block text-[10px] uppercase tracking-wider opacity-60" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
              Skor Terakhir
            </span>
            <div className="flex items-center gap-2 mt-0.5">
              <span className="text-base font-extrabold" style={{ color: 'var(--md-sys-color-primary)' }}>
                {summary.latestScore}
              </span>
              <span
                className="px-2 py-0.5 rounded-full text-[10px] font-bold"
                style={getGradeBadgeStyle(summary.latestGrade)}
              >
                {summary.latestGrade}
              </span>
            </div>
          </div>

          <div
            className="p-3 rounded-2xl border border-[var(--neu-border)]"
            style={{ background: 'var(--neu-surface-low)' }}
          >
            <span className="block text-[10px] uppercase tracking-wider opacity-60" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
              vs Tes Sebelumnya
            </span>
            <span
              className="text-base font-extrabold mt-0.5 block"
              style={{
                color:
                  summary.latestDelta === null
                    ? 'var(--md-sys-color-on-surface-variant)'
                    : summary.latestDelta > 0
                    ? '#34d399'
                    : summary.latestDelta < 0
                    ? '#f87171'
                    : 'var(--md-sys-color-on-surface)',
              }}
            >
              {summary.latestDelta === null
                ? 'Tes Pertama'
                : `${summary.latestDelta > 0 ? '▲ +' : summary.latestDelta < 0 ? '▼ ' : ''}${summary.latestDelta}`}
            </span>
          </div>

          <div
            className="p-3 rounded-2xl border border-[var(--neu-border)]"
            style={{ background: 'var(--neu-surface-low)' }}
          >
            <span className="block text-[10px] uppercase tracking-wider opacity-60" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
              Skor Tertinggi
            </span>
            <span className="text-base font-extrabold mt-0.5 block text-amber-400">
              {summary.highestScore} / 100
            </span>
          </div>
        </div>
      )}

      {/* Chronological Table */}
      <div>
        {title && (
          <h5
            className="text-xs font-bold uppercase tracking-wider opacity-70 mb-2.5"
            style={{ color: 'var(--md-sys-color-on-surface)' }}
          >
            {title}
          </h5>
        )}
        <div
          className="overflow-x-auto rounded-2xl border border-[var(--neu-border)]"
          style={{ background: 'var(--neu-surface-low)' }}
        >
          <table className="w-full text-[11px]" style={{ color: 'var(--md-sys-color-on-surface)' }}>
            <thead>
              <tr className="border-b" style={{ borderColor: 'var(--neu-border)' }}>
                <th className="px-3 py-2.5 text-left font-semibold opacity-60 whitespace-nowrap">Tanggal</th>
                <th className="px-3 py-2.5 text-left font-semibold opacity-60 whitespace-nowrap">Grade</th>
                <th className="px-3 py-2.5 text-left font-semibold opacity-60 whitespace-nowrap">Skor</th>
                <th className="px-3 py-2.5 text-left font-semibold opacity-60 whitespace-nowrap">Tren</th>
                <th className="px-3 py-2.5 text-left font-semibold opacity-60 whitespace-nowrap">Push-Up</th>
                <th className="px-3 py-2.5 text-left font-semibold opacity-60 whitespace-nowrap">Sit-Up</th>
                <th className="px-3 py-2.5 text-left font-semibold opacity-60 whitespace-nowrap">Pukulan</th>
                <th className="px-3 py-2.5 text-left font-semibold opacity-60 whitespace-nowrap">Tendangan</th>
                <th className="px-3 py-2.5 text-left font-semibold opacity-60 whitespace-nowrap">Skipping</th>
                <th className="px-3 py-2.5 text-left font-semibold opacity-60 whitespace-nowrap">Split D/S</th>
                {!compact && (
                  <th className="px-3 py-2.5 text-left font-semibold opacity-60 whitespace-nowrap">Catatan</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: 'var(--neu-border)' }}>
              {descRecords.map((t) => (
                <tr key={t.id} className="hover:bg-white/[0.03] transition-colors">
                  <td className="px-3 py-2.5 whitespace-nowrap font-medium">
                    {formatDate(t.test_date)}
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    <span
                      className="px-2 py-0.5 rounded-full text-[10px] font-bold"
                      style={getGradeBadgeStyle(t.grade)}
                    >
                      {t.grade}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap font-extrabold" style={{ color: 'var(--md-sys-color-primary)' }}>
                    {t.total_score}
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap font-bold">
                    {t.delta === null ? (
                      <span className="opacity-40">—</span>
                    ) : t.delta > 0 ? (
                      <span className="text-emerald-400">▲ +{t.delta}</span>
                    ) : t.delta < 0 ? (
                      <span className="text-red-400">▼ {t.delta}</span>
                    ) : (
                      <span className="opacity-60">0</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap">{t.push_up_30s ?? 0}x</td>
                  <td className="px-3 py-2.5 whitespace-nowrap">{t.sit_up_30s ?? 0}x</td>
                  <td className="px-3 py-2.5 whitespace-nowrap">{t.punches_30s ?? 0}x</td>
                  <td className="px-3 py-2.5 whitespace-nowrap">{t.kicks_30s ?? 0}x</td>
                  <td className="px-3 py-2.5 whitespace-nowrap">{t.skipping_sec ?? 0}s</td>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    {t.split_front_cm ?? 0} / {t.split_side_cm ?? 0} cm
                  </td>
                  {!compact && (
                    <td className="px-3 py-2.5 max-w-[200px] truncate opacity-80" title={t.notes || ''}>
                      {t.notes || '—'}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

