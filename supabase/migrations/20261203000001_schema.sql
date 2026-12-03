-- =============================================================================
-- AyoASN — skema inti
-- Aturan ujian disimpan per paket (packages + package_sections), tidak di-hard-code.
-- =============================================================================

-- ---------- Enum ----------
create type public.subtest as enum ('TWK', 'TIU', 'TKP');
create type public.difficulty_level as enum ('sedang', 'sulit', 'sangat_sulit');
create type public.attempt_status as enum ('in_progress', 'submitted', 'expired');
create type public.user_role as enum ('user', 'admin');

-- ---------- Util: updated_at ----------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------- Profil pengguna ----------
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  full_name   text,
  avatar_url  text,
  role        public.user_role not null default 'user',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

-- Buat profil otomatis saat user baru mendaftar (Google OAuth mengisi metadata nama & foto).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, avatar_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)),
    coalesce(new.raw_user_meta_data ->> 'avatar_url', new.raw_user_meta_data ->> 'picture')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- Katalog ----------
create table public.categories (
  id           uuid primary key default gen_random_uuid(),
  slug         text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name         text not null,
  description  text,
  sort_order   int not null default 0,
  is_active    boolean not null default true,
  created_at   timestamptz not null default now()
);

create table public.packages (
  id                uuid primary key default gen_random_uuid(),
  category_id       uuid not null references public.categories (id) on delete restrict,
  slug              text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title             text not null,
  description       text,
  difficulty        public.difficulty_level not null default 'sedang',
  duration_minutes  int not null default 100 check (duration_minutes between 1 and 600),
  is_premium        boolean not null default false,
  price             int check (price is null or price >= 0),
  shuffle_questions boolean not null default false,
  shuffle_options   boolean not null default false,
  passing_total     int check (passing_total is null or passing_total >= 0),
  is_published      boolean not null default false,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index packages_category_idx on public.packages (category_id);
create trigger packages_updated_at before update on public.packages
  for each row execute function public.set_updated_at();

-- Komposisi & aturan per subtes dalam satu paket.
create table public.package_sections (
  id              uuid primary key default gen_random_uuid(),
  package_id      uuid not null references public.packages (id) on delete cascade,
  subtest         public.subtest not null,
  sort_order      int not null,
  question_count  int not null check (question_count > 0),
  passing_grade   int not null check (passing_grade >= 0),
  correct_points  int not null default 5 check (correct_points > 0), -- dipakai TWK/TIU
  unique (package_id, subtest),
  unique (package_id, sort_order)
);

-- Preset ambang batas (mis. CPNS umum vs Sekolah Kedinasan).
create table public.passing_presets (
  id    uuid primary key default gen_random_uuid(),
  name  text not null unique,
  twk   int not null,
  tiu   int not null,
  tkp   int not null
);

-- ---------- Bank soal ----------
create table public.topics (
  id       uuid primary key default gen_random_uuid(),
  subtest  public.subtest not null,
  name     text not null,
  unique (subtest, name)
);

create table public.questions (
  id           uuid primary key default gen_random_uuid(),
  subtest      public.subtest not null,
  topic_id     uuid references public.topics (id) on delete set null,
  body         text not null,              -- markdown + $rumus$
  image_url    text,
  explanation  text,
  is_active    boolean not null default true,
  created_by   uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index questions_subtest_idx on public.questions (subtest);
create index questions_topic_idx on public.questions (topic_id);
create trigger questions_updated_at before update on public.questions
  for each row execute function public.set_updated_at();

-- RAHASIA: is_correct & weight tidak boleh terbaca peserta (lihat RLS & RPC).
create table public.question_options (
  id           uuid primary key default gen_random_uuid(),
  question_id  uuid not null references public.questions (id) on delete cascade,
  label        char(1) not null check (label in ('A', 'B', 'C', 'D', 'E')),
  body         text not null,
  image_url    text,
  is_correct   boolean not null default false,          -- TWK/TIU
  weight       smallint check (weight between 1 and 5), -- TKP
  unique (question_id, label)
);

create table public.package_questions (
  package_id   uuid not null references public.packages (id) on delete cascade,
  question_id  uuid not null references public.questions (id) on delete restrict,
  position     int not null default 0,
  primary key (package_id, question_id)
);
create index package_questions_question_idx on public.package_questions (question_id);

-- ---------- Akses paket premium (aktivasi manual oleh admin) ----------
create table public.package_access (
  user_id     uuid not null references auth.users (id) on delete cascade,
  package_id  uuid not null references public.packages (id) on delete cascade,
  granted_by  uuid references auth.users (id) on delete set null,
  granted_at  timestamptz not null default now(),
  expires_at  timestamptz,
  primary key (user_id, package_id)
);

-- ---------- Percobaan ujian ----------
create table public.attempts (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users (id) on delete cascade,
  package_id      uuid not null references public.packages (id) on delete cascade,
  status          public.attempt_status not null default 'in_progress',
  started_at      timestamptz not null default now(),
  deadline_at     timestamptz not null,
  submitted_at    timestamptz,
  question_order  uuid[] not null,         -- dibekukan saat mulai
  option_order    jsonb not null,          -- { "<question_id>": ["<option_id>", ...] }
  score_twk       int,
  score_tiu       int,
  score_tkp       int,
  score_total     int,
  correct_count   int,
  wrong_count     int,
  blank_count     int,
  passed          boolean,
  section_results jsonb                    -- rincian per subtes
);
create index attempts_user_idx on public.attempts (user_id, started_at desc);
create index attempts_package_idx on public.attempts (package_id, score_total desc);
create index attempts_open_deadline_idx on public.attempts (deadline_at) where status = 'in_progress';
-- Paling banyak satu percobaan berjalan per user per paket (mencegah double-klik "Mulai").
create unique index attempts_one_open_idx on public.attempts (user_id, package_id) where status = 'in_progress';

create table public.attempt_answers (
  attempt_id   uuid not null references public.attempts (id) on delete cascade,
  question_id  uuid not null references public.questions (id) on delete cascade,
  option_id    uuid references public.question_options (id) on delete set null,
  is_doubtful  boolean not null default false,
  updated_at   timestamptz not null default now(),
  primary key (attempt_id, question_id)
);

-- ---------- Artikel / tips ----------
create table public.articles (
  id            uuid primary key default gen_random_uuid(),
  slug          text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title         text not null,
  excerpt       text,
  body          text not null default '',
  cover_url     text,
  published_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create trigger articles_updated_at before update on public.articles
  for each row execute function public.set_updated_at();
