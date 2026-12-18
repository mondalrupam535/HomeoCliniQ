create table if not exists public.patient_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null,
  age smallint not null check (age between 0 and 120),
  gender text not null default 'prefer-not-to-say',
  height_cm numeric(5, 1),
  weight_kg numeric(5, 1),
  doctor_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  clinical_session_id text,
  title text not null default 'New consultation',
  status text not null default 'active'
    check (status in ('active', 'completed', 'requires_clinician', 'interrupted', 'error')),
  summary text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz
);

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('patient', 'assistant')),
  content text not null,
  created_at timestamptz not null default now()
);

create index if not exists conversations_user_updated_idx
  on public.conversations (user_id, updated_at desc);
create index if not exists chat_messages_conversation_created_idx
  on public.chat_messages (conversation_id, created_at);
create index if not exists chat_messages_user_created_idx
  on public.chat_messages (user_id, created_at);

create table if not exists public.gallery_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  file_name text not null,
  mime_type text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf')),
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 52428800),
  storage_path text not null unique,
  created_at timestamptz not null default now()
);

alter table public.patient_profiles enable row level security;
alter table public.conversations enable row level security;
alter table public.chat_messages enable row level security;
alter table public.gallery_items enable row level security;

revoke all on public.patient_profiles, public.conversations, public.chat_messages, public.gallery_items
  from public, anon, authenticated;
grant select, insert, update on public.patient_profiles to authenticated;
grant select, insert, update on public.conversations to authenticated;
grant select, insert on public.chat_messages to authenticated;
grant select, insert, delete on public.gallery_items to authenticated;

drop policy if exists "Patients manage their own profile" on public.patient_profiles;
create policy "Patients manage their own profile"
  on public.patient_profiles for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Patients manage their own conversations" on public.conversations;
create policy "Patients manage their own conversations"
  on public.conversations for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Patients read their own messages" on public.chat_messages;
create policy "Patients read their own messages"
  on public.chat_messages for select
  using (auth.uid() = user_id);

drop policy if exists "Patients add messages to their own conversations" on public.chat_messages;
create policy "Patients add messages to their own conversations"
  on public.chat_messages for insert
  with check (
    auth.uid() = user_id
    and exists (
      select 1
      from public.conversations
      where conversations.id = chat_messages.conversation_id
        and conversations.user_id = auth.uid()
    )
  );

drop policy if exists "Patients manage their own gallery metadata" on public.gallery_items;
create policy "Patients manage their own gallery metadata"
  on public.gallery_items for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'patient-gallery',
  'patient-gallery',
  false,
  52428800,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf']
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Patients read their own gallery files" on storage.objects;
create policy "Patients read their own gallery files"
  on storage.objects for select
  using (
    bucket_id = 'patient-gallery'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Patients upload their own gallery files" on storage.objects;
create policy "Patients upload their own gallery files"
  on storage.objects for insert
  with check (
    bucket_id = 'patient-gallery'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Patients delete their own gallery files" on storage.objects;
create policy "Patients delete their own gallery files"
  on storage.objects for delete
  using (
    bucket_id = 'patient-gallery'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
