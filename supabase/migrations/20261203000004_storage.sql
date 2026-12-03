-- =============================================================================
-- AyoASN — Storage: bucket gambar soal & artikel.
-- Dibaca publik (gambar soal tidak memuat kunci), hanya admin yang boleh menulis.
-- =============================================================================
insert into storage.buckets (id, name, public)
values ('question-images', 'question-images', true)
on conflict (id) do nothing;

create policy "question-images: admin upload" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'question-images' and (select public.is_admin()));

create policy "question-images: admin ubah" on storage.objects
  for update to authenticated
  using (bucket_id = 'question-images' and (select public.is_admin()))
  with check (bucket_id = 'question-images' and (select public.is_admin()));

create policy "question-images: admin hapus" on storage.objects
  for delete to authenticated
  using (bucket_id = 'question-images' and (select public.is_admin()));
