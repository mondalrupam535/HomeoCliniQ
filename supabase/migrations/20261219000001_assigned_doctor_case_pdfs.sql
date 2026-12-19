drop policy if exists "Assigned doctors read patient case PDFs" on storage.objects;
create policy "Assigned doctors read patient case PDFs"
  on storage.objects for select
  using (
    bucket_id = 'patient-gallery'
    and (storage.foldername(name))[2] = 'case-summaries'
    and exists (
      select 1
      from public.patient_profiles
      where patient_profiles.user_id::text = (storage.foldername(name))[1]
        and patient_profiles.connected_doctor_id = auth.uid()
    )
  );
