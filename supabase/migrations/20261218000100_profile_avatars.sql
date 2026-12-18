alter table public.patient_profiles
  add column if not exists avatar_path text;
