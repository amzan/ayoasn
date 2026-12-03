-- Project Supabase baru tidak lagi memberi hak tabel otomatis ke anon/authenticated/service_role,
-- jadi hak diberikan eksplisit di sini. RLS (20261203000002) tetap penyaring baris.

grant all on all tables in schema public to service_role;

-- Baca: RLS menentukan baris yang terlihat.
grant select on all tables in schema public to anon, authenticated;
revoke all on public.questions, public.question_options, public.package_questions from anon;

-- Tulis langsung hanya oleh admin (kebijakan "admin kelola"); ujian ditulis lewat RPC security definer.
grant insert, update, delete on
  public.categories, public.topics, public.packages, public.package_sections, public.passing_presets,
  public.questions, public.question_options, public.package_questions, public.package_access, public.articles
  to authenticated;
grant update (full_name, avatar_url) on public.profiles to authenticated;
