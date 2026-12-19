grant delete on public.appointments to authenticated;

drop policy if exists "Doctors delete appointments" on public.appointments;
create policy "Doctors delete appointments"
  on public.appointments for delete to authenticated
  using (
    doctor_id = auth.uid()
  );
