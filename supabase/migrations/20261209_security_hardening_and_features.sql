-- ==============================================================================
-- 20261209_security_hardening_and_features.sql
-- Consolidated Security Hardening, RLS Lockdown, and Feature Schema Extensions
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Harden Helper Functions & Triggers (search_path + service_role support)
-- ------------------------------------------------------------------------------
create or replace function public.is_owner()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'owner'
  );
$$;

create or replace function public.is_manager()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role in ('owner', 'pelatih')
  );
$$;

create or replace function public.prevent_role_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Allow service_role / postgres SQL editor (auth.uid() is null) or an existing owner
  if auth.uid() is not null and not public.is_owner() then
    if new.role is distinct from old.role then
      raise exception 'Unauthorized: Only an owner can modify user roles.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_prevent_role_escalation on public.profiles;
create trigger trg_prevent_role_escalation
before update on public.profiles
for each row execute function public.prevent_role_escalation();

-- Prevent self-assigned privilege escalation on public signUp
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  requested_role text;
begin
  requested_role := coalesce(new.raw_user_meta_data->>'role', 'ortu');
  -- Only allow 'ortu' by default unless created by service_role/admin
  if requested_role not in ('owner', 'pelatih', 'ortu') then
    requested_role := 'ortu';
  end if;

  insert into public.profiles (id, full_name, role, phone, avatar_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    requested_role,
    coalesce(new.raw_user_meta_data->>'phone', ''),
    ''
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

-- ------------------------------------------------------------------------------
-- 2. Lock Down Permissive / Anon RLS Policies
-- ------------------------------------------------------------------------------

-- PROFILES
drop policy if exists "Allow public read access to profiles" on public.profiles;
drop policy if exists "Allow public insert to profiles" on public.profiles;
drop policy if exists "profiles_select_all" on public.profiles;
drop policy if exists "profiles_read_policy" on public.profiles;
drop policy if exists "profiles_write_policy" on public.profiles;
drop policy if exists "profiles_select_authenticated" on public.profiles;
drop policy if exists "profiles_update_self_or_owner" on public.profiles;
drop policy if exists "profiles_insert_owner" on public.profiles;
drop policy if exists "profiles_delete_owner" on public.profiles;

create policy "profiles_select_authenticated"
  on public.profiles for select
  using (auth.uid() = id or public.is_manager());

create policy "profiles_update_self_or_owner"
  on public.profiles for update
  using (auth.uid() = id or public.is_owner())
  with check (auth.uid() = id or public.is_owner());

create policy "profiles_insert_owner"
  on public.profiles for insert
  with check (public.is_owner());

create policy "profiles_delete_owner"
  on public.profiles for delete
  using (public.is_owner());

-- STUDENTS (No anon read, no parent delete)
drop policy if exists "Allow public read access to students" on public.students;
drop policy if exists "students_read_policy" on public.students;
drop policy if exists "students_write_policy" on public.students;
drop policy if exists "students_manager_all" on public.students;
drop policy if exists "students_select_authorized" on public.students;
drop policy if exists "students_manager_write" on public.students;

create policy "students_select_authorized"
  on public.students for select
  using (public.is_manager() or parent_id = auth.uid());

create policy "students_manager_write"
  on public.students for all
  using (public.is_manager())
  with check (public.is_manager());

-- REGISTRATIONS (Managers only; public registration goes via /api/register)
drop policy if exists "Allow read access to registrations" on public.registrations;
drop policy if exists "Allow public insert to registrations" on public.registrations;
drop policy if exists "registrations_manager_all" on public.registrations;

create policy "registrations_manager_all"
  on public.registrations for all
  using (public.is_manager())
  with check (public.is_manager());

-- NOTIFICATIONS (User's own notifications or owner)
drop policy if exists "Allow read/write access to notifications" on public.notifications;
drop policy if exists "notifications_select_own" on public.notifications;
drop policy if exists "notifications_update_own" on public.notifications;
drop policy if exists "notifications_manager_insert" on public.notifications;
drop policy if exists "notifications_select_own_or_owner" on public.notifications;
drop policy if exists "notifications_update_own_or_owner" on public.notifications;
drop policy if exists "notifications_insert_manager" on public.notifications;
drop policy if exists "notifications_delete_own_or_owner" on public.notifications;

create policy "notifications_select_own_or_owner"
  on public.notifications for select
  using (user_id = auth.uid()::text or public.is_owner());

create policy "notifications_update_own_or_owner"
  on public.notifications for update
  using (user_id = auth.uid()::text or public.is_owner())
  with check (user_id = auth.uid()::text or public.is_owner());

create policy "notifications_insert_manager"
  on public.notifications for insert
  with check (public.is_manager());

create policy "notifications_delete_own_or_owner"
  on public.notifications for delete
  using (user_id = auth.uid()::text or public.is_owner());

-- COACHES (Managers only; protect honor_rate & phone from anon/ortu)
drop policy if exists "Allow public read access to coaches" on public.coaches;
drop policy if exists "coaches_read_managers" on public.coaches;
drop policy if exists "coaches_owner_write" on public.coaches;
drop policy if exists "coaches_select_managers" on public.coaches;
drop policy if exists "coaches_owner_all" on public.coaches;

create policy "coaches_select_managers"
  on public.coaches for select
  using (public.is_manager());

create policy "coaches_owner_all"
  on public.coaches for all
  using (public.is_owner())
  with check (public.is_owner());

-- FINANCE TRANSACTIONS (Owner only)
drop policy if exists "Allow public read access to finance_transactions" on public.finance_transactions;
drop policy if exists "finance_owner_all" on public.finance_transactions;

create policy "finance_owner_all"
  on public.finance_transactions for all
  using (public.is_owner())
  with check (public.is_owner());

-- Ensure student_physical_tests exists with RLS
create table if not exists public.student_physical_tests (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  tester_id uuid references public.profiles(id) on delete set null,
  test_date date not null default current_date,
  reaction_time_ms numeric,
  punch_speed_30s integer,
  kick_speed_30s integer,
  skipping_30s integer,
  skipping_1m integer,
  plank_seconds integer,
  split_front_cm numeric,
  split_side_cm numeric,
  notes text,
  created_at timestamptz default now()
);

alter table public.student_physical_tests enable row level security;
drop policy if exists "physical_tests_select" on public.student_physical_tests;
drop policy if exists "physical_tests_manager_write" on public.student_physical_tests;

create policy "physical_tests_select"
  on public.student_physical_tests for select
  using (
    public.is_manager()
    or exists (
      select 1 from public.students s
      where s.id = student_id and s.parent_id = auth.uid()
    )
  );

create policy "physical_tests_manager_write"
  on public.student_physical_tests for all
  using (public.is_manager())
  with check (public.is_manager());

-- ------------------------------------------------------------------------------
-- 3. Feature Schema Extensions
-- ------------------------------------------------------------------------------

-- 3A. Centralized Dojo Settings
create table if not exists public.dojo_settings (
  id text primary key default 'default',
  dojo_name text not null default 'Dojo KKI DPL',
  bank_name text not null default 'Bank JAGO',
  bank_account_number text not null default '501072411966',
  bank_account_holder text not null default 'Bendahara Dojo KKI DPL',
  default_monthly_fee integer not null default 20000,
  exam_min_attendance_pct integer not null default 75,
  whatsapp_contact text not null default '6281234567890',
  maps_url text not null default 'https://maps.google.com',
  address text not null default 'GOR / Aula Latihan Dojo KKI DPL',
  updated_at timestamptz default now()
);

insert into public.dojo_settings (id)
values ('default')
on conflict (id) do nothing;

alter table public.dojo_settings enable row level security;
drop policy if exists "dojo_settings_read_all" on public.dojo_settings;
drop policy if exists "dojo_settings_owner_write" on public.dojo_settings;

create policy "dojo_settings_read_all"
  on public.dojo_settings for select
  using (true);

create policy "dojo_settings_owner_write"
  on public.dojo_settings for all
  using (public.is_owner())
  with check (public.is_owner());

-- 3B. Fee Payment Proof Submission (Ortu -> Owner verification)
alter table public.fees add column if not exists payment_proof_note text;
alter table public.fees add column if not exists submitted_at timestamptz;

drop policy if exists "fees_parent_submit_proof" on public.fees;
create policy "fees_parent_submit_proof"
  on public.fees for update
  using (
    exists (
      select 1 from public.students s
      where s.id = student_id and s.parent_id = auth.uid()
    )
  )
  with check (
    status = 'menunggu_verifikasi'
    and exists (
      select 1 from public.students s
      where s.id = student_id and s.parent_id = auth.uid()
    )
  );

-- 3C. Parent Leave / Absence Requests (Izin / Sakit)
create table if not exists public.leave_requests (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  parent_id uuid references public.profiles(id) on delete set null,
  request_date date not null,
  reason_type text not null check (reason_type in ('izin', 'sakit')),
  notes text,
  status text not null default 'pending' check (status in ('pending', 'disetujui', 'ditolak')),
  created_at timestamptz default now()
);

alter table public.leave_requests enable row level security;
drop policy if exists "leave_requests_select" on public.leave_requests;
drop policy if exists "leave_requests_parent_insert" on public.leave_requests;
drop policy if exists "leave_requests_manager_update" on public.leave_requests;

create policy "leave_requests_select"
  on public.leave_requests for select
  using (
    public.is_manager()
    or parent_id = auth.uid()
    or exists (
      select 1 from public.students s
      where s.id = student_id and s.parent_id = auth.uid()
    )
  );

create policy "leave_requests_parent_insert"
  on public.leave_requests for insert
  with check (
    public.is_manager()
    or exists (
      select 1 from public.students s
      where s.id = student_id and s.parent_id = auth.uid()
    )
  );

create policy "leave_requests_manager_update"
  on public.leave_requests for update
  using (public.is_manager())
  with check (public.is_manager());

-- 3D. Exam Participant Detailed Scores & Notes
alter table public.exam_participants add column if not exists score_kihon numeric;
alter table public.exam_participants add column if not exists score_kata numeric;
alter table public.exam_participants add column if not exists score_kumite numeric;
alter table public.exam_participants add column if not exists score numeric;
alter table public.exam_participants add column if not exists grade text;
alter table public.exam_participants add column if not exists score_notes text;

