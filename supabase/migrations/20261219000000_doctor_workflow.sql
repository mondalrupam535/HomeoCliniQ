create table if not exists public.doctor_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null,
  clinic_name text not null,
  chamber_address text not null,
  contact_phone text not null,
  contact_email text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.patient_profiles
  add column if not exists connected_doctor_id uuid
  references public.doctor_profiles (user_id) on delete set null;

create index if not exists patient_profiles_connected_doctor_idx
  on public.patient_profiles (connected_doctor_id);

create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  doctor_id uuid not null references public.doctor_profiles (user_id) on delete cascade,
  patient_id uuid not null references public.patient_profiles (user_id) on delete cascade,
  scheduled_at timestamptz not null,
  duration_minutes smallint not null default 30 check (duration_minutes between 10 and 240),
  visit_type text not null check (visit_type in ('video_consultation', 'clinic_visit', 'phone_consultation')),
  notes text,
  status text not null default 'scheduled' check (status in ('scheduled', 'cancelled', 'completed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists appointments_doctor_schedule_idx
  on public.appointments (doctor_id, scheduled_at)
  where status = 'scheduled';
create index if not exists appointments_patient_schedule_idx
  on public.appointments (patient_id, scheduled_at)
  where status = 'scheduled';

create table if not exists public.doctor_notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_user_id uuid not null references auth.users (id) on delete cascade,
  notification_type text not null check (notification_type in ('new_case', 'doctor_message')),
  patient_user_id uuid references public.patient_profiles (user_id) on delete cascade,
  conversation_id uuid references public.conversations (id) on delete cascade,
  message_id uuid references public.chat_messages (id) on delete cascade,
  title text not null,
  body text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz
);

create unique index if not exists doctor_notifications_case_unique_idx
  on public.doctor_notifications (recipient_user_id, conversation_id)
  where notification_type = 'new_case';
create unique index if not exists doctor_notifications_message_unique_idx
  on public.doctor_notifications (recipient_user_id, message_id)
  where notification_type = 'doctor_message';
create index if not exists doctor_notifications_recipient_created_idx
  on public.doctor_notifications (recipient_user_id, created_at desc);

alter table public.doctor_profiles enable row level security;
alter table public.appointments enable row level security;
alter table public.doctor_notifications enable row level security;

revoke all on public.doctor_profiles, public.appointments, public.doctor_notifications
  from public, anon, authenticated;
grant select, insert, update on public.doctor_profiles to authenticated;
grant select, insert, update on public.appointments to authenticated;
grant select on public.doctor_notifications to authenticated;
grant update (read_at) on public.doctor_notifications to authenticated;

drop policy if exists "Authenticated users read active doctor profiles" on public.doctor_profiles;
create policy "Authenticated users read active doctor profiles"
  on public.doctor_profiles for select to authenticated
  using (is_active or auth.uid() = user_id);

drop policy if exists "Doctors manage their own profile" on public.doctor_profiles;
create policy "Doctors manage their own profile"
  on public.doctor_profiles for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Patients manage their own profile" on public.patient_profiles;
create policy "Patients manage their own profile"
  on public.patient_profiles for all to authenticated
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and (
      connected_doctor_id is null
      or exists (
        select 1 from public.doctor_profiles
        where doctor_profiles.user_id = patient_profiles.connected_doctor_id
          and doctor_profiles.is_active
      )
    )
  );

drop policy if exists "Assigned doctors read patient profiles" on public.patient_profiles;
create policy "Assigned doctors read patient profiles"
  on public.patient_profiles for select to authenticated
  using (connected_doctor_id = auth.uid());

drop policy if exists "Assigned doctors read completed patient cases" on public.conversations;
create policy "Assigned doctors read completed patient cases"
  on public.conversations for select to authenticated
  using (
    status = 'completed'
    and summary is not null
    and exists (
      select 1 from public.patient_profiles
      where patient_profiles.user_id = conversations.user_id
        and patient_profiles.connected_doctor_id = auth.uid()
    )
  );

drop policy if exists "Assigned doctors read completed case messages" on public.chat_messages;
create policy "Assigned doctors read completed case messages"
  on public.chat_messages for select to authenticated
  using (
    exists (
      select 1
      from public.conversations
      join public.patient_profiles
        on patient_profiles.user_id = conversations.user_id
      where conversations.id = chat_messages.conversation_id
        and conversations.status = 'completed'
        and conversations.summary is not null
        and patient_profiles.connected_doctor_id = auth.uid()
    )
  );

drop policy if exists "Patients add messages to their own conversations" on public.chat_messages;
create policy "Patients add messages to their own conversations"
  on public.chat_messages for insert to authenticated
  with check (
    auth.uid() = user_id
    and role in ('patient', 'assistant')
    and exists (
      select 1
      from public.conversations
      where conversations.id = chat_messages.conversation_id
        and conversations.user_id = auth.uid()
    )
  );

drop policy if exists "Assigned doctors send patient messages" on public.chat_messages;
create policy "Assigned doctors send patient messages"
  on public.chat_messages for insert to authenticated
  with check (
    role = 'doctor'
    and exists (
      select 1
      from public.conversations
      join public.patient_profiles
        on patient_profiles.user_id = conversations.user_id
      where conversations.id = chat_messages.conversation_id
        and conversations.user_id = chat_messages.user_id
        and conversations.status = 'completed'
        and conversations.summary is not null
        and patient_profiles.connected_doctor_id = auth.uid()
    )
  );

alter table public.chat_messages
  drop constraint if exists chat_messages_role_check;
alter table public.chat_messages
  add constraint chat_messages_role_check
  check (role in ('patient', 'assistant', 'doctor'));

grant select, insert on public.chat_messages to authenticated;

drop policy if exists "Participants read appointments" on public.appointments;
create policy "Participants read appointments"
  on public.appointments for select to authenticated
  using (doctor_id = auth.uid() or patient_id = auth.uid());

drop policy if exists "Doctors schedule appointments for assigned patients" on public.appointments;
create policy "Doctors schedule appointments for assigned patients"
  on public.appointments for insert to authenticated
  with check (
    doctor_id = auth.uid()
    and scheduled_at > now()
    and exists (
      select 1 from public.patient_profiles
      where patient_profiles.user_id = appointments.patient_id
        and patient_profiles.connected_doctor_id = auth.uid()
    )
  );

drop policy if exists "Doctors update appointments for assigned patients" on public.appointments;
create policy "Doctors update appointments for assigned patients"
  on public.appointments for update to authenticated
  using (
    doctor_id = auth.uid()
    and exists (
      select 1 from public.patient_profiles
      where patient_profiles.user_id = appointments.patient_id
        and patient_profiles.connected_doctor_id = auth.uid()
    )
  )
  with check (
    doctor_id = auth.uid()
    and exists (
      select 1 from public.patient_profiles
      where patient_profiles.user_id = appointments.patient_id
        and patient_profiles.connected_doctor_id = auth.uid()
    )
  );

drop policy if exists "Recipients read their notifications" on public.doctor_notifications;
create policy "Recipients read their notifications"
  on public.doctor_notifications for select to authenticated
  using (recipient_user_id = auth.uid());

drop policy if exists "Recipients mark their notifications read" on public.doctor_notifications;
create policy "Recipients mark their notifications read"
  on public.doctor_notifications for update to authenticated
  using (recipient_user_id = auth.uid())
  with check (recipient_user_id = auth.uid());

create or replace function public.notify_doctor_of_completed_case()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  assigned_doctor_id uuid;
  patient_name text;
begin
  if new.status <> 'completed' or new.summary is null then
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if old.status is not distinct from new.status
      and old.summary is not distinct from new.summary then
      return new;
    end if;
  end if;

  select connected_doctor_id, full_name
    into assigned_doctor_id, patient_name
  from public.patient_profiles
  where user_id = new.user_id;

  if assigned_doctor_id is not null then
    insert into public.doctor_notifications (
      recipient_user_id,
      notification_type,
      patient_user_id,
      conversation_id,
      title,
      body
    )
    values (
      assigned_doctor_id,
      'new_case',
      new.user_id,
      new.id,
      'New patient case',
      patient_name || ' completed a clinical interview. The case is ready for review.'
    )
    on conflict (recipient_user_id, conversation_id)
      where notification_type = 'new_case'
      do nothing;
  end if;

  return new;
end;
$$;

create or replace function public.notify_patient_of_doctor_message()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  doctor_name text;
begin
  if new.role <> 'doctor' then
    return new;
  end if;

  select display_name
    into doctor_name
  from public.patient_profiles
  join public.doctor_profiles
    on doctor_profiles.user_id = patient_profiles.connected_doctor_id
  where patient_profiles.user_id = new.user_id;

  if doctor_name is not null then
    insert into public.doctor_notifications (
      recipient_user_id,
      notification_type,
      patient_user_id,
      conversation_id,
      message_id,
      title,
      body
    )
    values (
      new.user_id,
      'doctor_message',
      new.user_id,
      new.conversation_id,
      new.id,
      'New message from your doctor',
      left(new.content, 180)
    );
  end if;

  return new;
end;
$$;

revoke all on function public.notify_doctor_of_completed_case() from public, anon, authenticated;
revoke all on function public.notify_patient_of_doctor_message() from public, anon, authenticated;

drop trigger if exists notify_doctor_after_case_completion on public.conversations;
create trigger notify_doctor_after_case_completion
  after insert or update on public.conversations
  for each row
  when (new.status = 'completed' and new.summary is not null)
  execute function public.notify_doctor_of_completed_case();

drop trigger if exists notify_patient_after_doctor_message on public.chat_messages;
create trigger notify_patient_after_doctor_message
  after insert on public.chat_messages
  for each row
  when (new.role = 'doctor')
  execute function public.notify_patient_of_doctor_message();

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'doctor_notifications'
    ) then
      alter publication supabase_realtime add table public.doctor_notifications;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'appointments'
    ) then
      alter publication supabase_realtime add table public.appointments;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'chat_messages'
    ) then
      alter publication supabase_realtime add table public.chat_messages;
    end if;
  end if;
end;
$$;
