create or replace function public.notify_patient_of_doctor_message()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  doctor_name text;
  assigned_doctor_id uuid;
begin
  if new.role <> 'doctor' then
    return new;
  end if;

  select dp.display_name, pp.connected_doctor_id
    into doctor_name, assigned_doctor_id
  from public.patient_profiles pp
  join public.conversations c
    on c.user_id = pp.user_id
   and c.id = new.conversation_id
  join public.doctor_profiles dp
    on dp.user_id = pp.connected_doctor_id
  where pp.user_id = new.user_id;

  if assigned_doctor_id is null then
    return new;
  end if;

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
    case
      when coalesce(trim(doctor_name), '') = '' then 'New message from your doctor'
      else 'New message from Dr. ' || doctor_name
    end,
    left(new.content, 180)
  )
  on conflict do nothing;

  return new;
end;
$$;

revoke all on function public.notify_patient_of_doctor_message() from public, anon, authenticated;

drop trigger if exists notify_patient_after_doctor_message on public.chat_messages;
create trigger notify_patient_after_doctor_message
  after insert on public.chat_messages
  for each row
  when (new.role = 'doctor')
  execute function public.notify_patient_of_doctor_message();
