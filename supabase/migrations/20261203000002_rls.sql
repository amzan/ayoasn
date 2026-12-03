-- =============================================================================
-- AyoASN — Row Level Security
-- Prinsip:
--   * Peserta hanya membaca data miliknya sendiri (profil, percobaan, jawaban, akses).
--   * Katalog publik (kategori/paket/artikel yang aktif) bisa dibaca siapa saja.
--   * Bank soal (questions, question_options, package_questions) TIDAK bisa dibaca
--     peserta sama sekali — soal disajikan lewat RPC security definer tanpa kunci.
--   * Semua penulisan oleh peserta ke attempts/attempt_answers hanya lewat RPC.
-- =============================================================================

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'admin'
  );
$$;

alter table public.profiles          enable row level security;
alter table public.categories        enable row level security;
alter table public.packages          enable row level security;
alter table public.package_sections  enable row level security;
alter table public.passing_presets   enable row level security;
alter table public.topics            enable row level security;
alter table public.questions         enable row level security;
alter table public.question_options  enable row level security;
alter table public.package_questions enable row level security;
alter table public.package_access    enable row level security;
alter table public.attempts          enable row level security;
alter table public.attempt_answers   enable row level security;
alter table public.articles          enable row level security;

-- ---------- profiles ----------
create policy "profiles: baca milik sendiri atau admin" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));

create policy "profiles: ubah milik sendiri" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create policy "profiles: admin ubah semua" on public.profiles
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- Peserta hanya boleh mengubah nama & foto, bukan role.
revoke update on public.profiles from anon, authenticated;
grant update (full_name, avatar_url) on public.profiles to authenticated;
-- Admin mengubah role lewat RPC admin_set_role (security definer).

-- ---------- Katalog publik ----------
create policy "categories: baca yang aktif" on public.categories
  for select to anon, authenticated
  using (is_active or (select public.is_admin()));
create policy "categories: admin kelola" on public.categories
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "packages: baca yang terbit" on public.packages
  for select to anon, authenticated
  using (is_published or (select public.is_admin()));
create policy "packages: admin kelola" on public.packages
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "package_sections: baca untuk paket terbit" on public.package_sections
  for select to anon, authenticated
  using (
    exists (select 1 from public.packages p where p.id = package_id and p.is_published)
    or (select public.is_admin())
  );
create policy "package_sections: admin kelola" on public.package_sections
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "passing_presets: baca semua" on public.passing_presets
  for select to anon, authenticated using (true);
create policy "passing_presets: admin kelola" on public.passing_presets
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "topics: baca semua" on public.topics
  for select to anon, authenticated using (true);
create policy "topics: admin kelola" on public.topics
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "articles: baca yang terbit" on public.articles
  for select to anon, authenticated
  using ((published_at is not null and published_at <= now()) or (select public.is_admin()));
create policy "articles: admin kelola" on public.articles
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- ---------- Bank soal: hanya admin ----------
create policy "questions: admin saja" on public.questions
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "question_options: admin saja" on public.question_options
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "package_questions: admin saja" on public.package_questions
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- Lapisan kedua: anon tidak punya hak apa pun atas tabel rahasia.
revoke all on public.questions, public.question_options, public.package_questions from anon;

-- ---------- Akses paket ----------
create policy "package_access: baca milik sendiri" on public.package_access
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
create policy "package_access: admin kelola" on public.package_access
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- ---------- Percobaan & jawaban: baca milik sendiri, tulis hanya via RPC ----------
create policy "attempts: baca milik sendiri" on public.attempts
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

create policy "attempt_answers: baca milik sendiri" on public.attempt_answers
  for select to authenticated
  using (
    exists (
      select 1 from public.attempts a
      where a.id = attempt_id and a.user_id = (select auth.uid())
    )
    or (select public.is_admin())
  );

revoke insert, update, delete on public.attempts, public.attempt_answers from anon, authenticated;
