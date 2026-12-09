import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

// Simple in-memory rate limiter per IP (max 5 registrations per 10 minutes)
const rateMap = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = rateMap.get(ip);
  if (!entry || now > entry.resetAt) {
    rateMap.set(ip, { count: 1, resetAt: now + 10 * 60 * 1000 });
    return true;
  }
  if (entry.count >= 5) return false;
  entry.count += 1;
  return true;
}

export async function POST(request: NextRequest) {
  try {
    if (!supabaseUrl || !serviceRoleKey) {
      return NextResponse.json(
        { error: 'Konfigurasi server pendaftaran belum lengkap (SUPABASE_SERVICE_ROLE_KEY).' },
        { status: 500 }
      );
    }

    const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
    if (!checkRateLimit(ip)) {
      return NextResponse.json(
        { error: 'Terlalu banyak percobaan pendaftaran. Silakan coba beberapa menit lagi.' },
        { status: 429 }
      );
    }

    const body = await request.json();
    const fullName = String(body.full_name || '').trim();
    const nik = String(body.nik || '').replace(/\D/g, '');
    const birthPlace = String(body.birth_place || '').trim();
    const birthDate = String(body.birth_date || '').trim();
    const gender = body.gender === 'Perempuan' ? 'Perempuan' : 'Laki-laki';
    const parentName = String(body.parent_name || '').trim();
    const parentJob = String(body.parent_job || '').trim();
    const phone = String(body.phone || '').trim();
    const address = String(body.address || '').trim();
    const medicalHistory = String(body.medical_history || '').trim();
    const height = body.height ? Number(body.height) : null;
    const weight = body.weight ? Number(body.weight) : null;

    if (!fullName || !birthDate || !parentName || !phone || !address) {
      return NextResponse.json(
        { error: 'Nama siswa, tanggal lahir, nama orang tua, no. HP, dan alamat wajib diisi.' },
        { status: 400 }
      );
    }

    if (nik.length !== 16) {
      return NextResponse.json({ error: 'NIK harus terdiri dari tepat 16 digit angka.' }, { status: 400 });
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: inserted, error: insertError } = await supabaseAdmin
      .from('registrations')
      .insert([
        {
          full_name: fullName,
          nik,
          birth_place: birthPlace,
          birth_date: birthDate,
          gender,
          parent_name: parentName,
          parent_job: parentJob,
          phone,
          address,
          medical_history: medicalHistory,
          height: height && !Number.isNaN(height) ? height : null,
          weight: weight && !Number.isNaN(weight) ? weight : null,
          status: 'menunggu',
        },
      ])
      .select('id')
      .single();

    if (insertError) {
      return NextResponse.json({ error: insertError.message }, { status: 400 });
    }

    // Notify all owners server-side without exposing profiles/notifications to anon
    const { data: owners } = await supabaseAdmin
      .from('profiles')
      .select('id')
      .eq('role', 'owner');

    if (owners && owners.length > 0) {
      await supabaseAdmin.from('notifications').insert(
        owners.map((o) => ({
          user_id: o.id,
          title: 'Pendaftaran Siswa Baru',
          message: `Pendaftar baru: ${fullName} (Ortu: ${parentName}).`,
          type: 'pendaftaran',
          is_read: false,
        }))
      );
    }

    return NextResponse.json({ success: true, id: inserted?.id });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Terjadi kesalahan server' }, { status: 500 });
  }
}

