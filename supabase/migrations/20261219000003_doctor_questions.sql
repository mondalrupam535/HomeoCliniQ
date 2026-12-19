create table if not exists public.doctor_questions (
  id uuid primary key default gen_random_uuid(),
  doctor_id uuid not null references public.doctor_profiles (user_id) on delete cascade,
  question text not null,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists doctor_questions_doctor_position_idx
  on public.doctor_questions (doctor_id, position);

alter table public.doctor_questions enable row level security;

grant select, insert, update, delete on public.doctor_questions to authenticated;

drop policy if exists "Doctors manage their questions" on public.doctor_questions;
create policy "Doctors manage their questions"
  on public.doctor_questions for all to authenticated
  using (doctor_id = auth.uid())
  with check (doctor_id = auth.uid());

drop policy if exists "Connected patients read doctor questions" on public.doctor_questions;
create policy "Connected patients read doctor questions"
  on public.doctor_questions for select to authenticated
  using (
    exists (
      select 1
      from public.patient_profiles
      where patient_profiles.user_id = auth.uid()
        and patient_profiles.connected_doctor_id = doctor_questions.doctor_id
    )
  );
