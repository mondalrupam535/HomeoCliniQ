alter table public.doctor_notifications
  drop constraint if exists doctor_notifications_notification_type_check;

alter table public.doctor_notifications
  add constraint doctor_notifications_notification_type_check
  check (notification_type in ('new_case', 'doctor_message', 'patient_connected'));

create unique index if not exists doctor_notifications_connection_unique_idx
  on public.doctor_notifications (recipient_user_id, patient_user_id)
  where notification_type = 'patient_connected';

create or replace function public.notify_doctor_of_patient_connection()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  patient_name text;
begin
  if new.connected_doctor_id is null then
    return new;
  end if;

  if tg_op = 'UPDATE'
    and old.connected_doctor_id is not distinct from new.connected_doctor_id then
    return new;
  end if;

  select full_name
    into patient_name
  from public.patient_profiles
  where user_id = new.user_id;

  insert into public.doctor_notifications (
    recipient_user_id,
    notification_type,
    patient_user_id,
    title,
    body
  )
  values (
    new.connected_doctor_id,
    'patient_connected',
    new.user_id,
    'New patient connection',
    coalesce(patient_name, 'A patient') || ' connected to your practice.'
  )
  on conflict (recipient_user_id, patient_user_id)
    where notification_type = 'patient_connected'
  do nothing;

  return new;
end;
$$;

revoke all on function public.notify_doctor_of_patient_connection() from public, anon, authenticated;

drop trigger if exists notify_doctor_after_patient_connection on public.patient_profiles;
create trigger notify_doctor_after_patient_connection
  after insert or update of connected_doctor_id on public.patient_profiles
  for each row
  execute function public.notify_doctor_of_patient_connection();

grant delete on public.doctor_notifications to authenticated;

drop policy if exists "Recipients delete their notifications" on public.doctor_notifications;
create policy "Recipients delete their notifications"
  on public.doctor_notifications for delete to authenticated
  using (recipient_user_id = auth.uid());
