import { rawClient } from './supabaseClient';

export interface DojoSettings {
  id: string;
  dojo_name: string;
  bank_name: string;
  bank_account_number: string;
  bank_account_holder: string;
  default_monthly_fee: number;
  exam_min_attendance_pct: number;
  whatsapp_contact: string;
  maps_url: string;
  address: string;
  updated_at?: string;
}

export const DEFAULT_DOJO_SETTINGS: DojoSettings = {
  id: 'default',
  dojo_name: 'Dojo KKI DPL',
  bank_name: 'Bank JAGO',
  bank_account_number: '501072411966',
  bank_account_holder: 'Bendahara Dojo KKI DPL',
  default_monthly_fee: 20000,
  exam_min_attendance_pct: 75,
  whatsapp_contact: '6281234567890',
  maps_url: 'https://maps.google.com/?q=Dojo+KKI+DPL',
  address: 'GOR / Aula Latihan Dojo KKI DPL',
};

export async function fetchDojoSettings(): Promise<DojoSettings> {
  try {
    const { data, error } = await rawClient
      .from('dojo_settings')
      .select('*')
      .eq('id', 'default')
      .maybeSingle();

    if (!error && data) {
      return { ...DEFAULT_DOJO_SETTINGS, ...data };
    }
  } catch {
    // Fallback to defaults if table hasn't been migrated yet
  }
  return DEFAULT_DOJO_SETTINGS;
}

/**
 * Returns YYYY-MM-DD in the local timezone (WIB/browser local) instead of UTC.
 * Prevents off-by-one day bugs between 00:00 and 07:00 WIB.
 */
export function getLocalDateString(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Parses a YYYY-MM-DD string safely into { year, month (1-12), day } without UTC shift.
 */
export function parseDateParts(dateStr: string): { year: number; month: number; day: number } | null {
  if (!dateStr) return null;
  const clean = dateStr.split('T')[0];
  const parts = clean.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  return { year: parts[0], month: parts[1], day: parts[2] };
}

