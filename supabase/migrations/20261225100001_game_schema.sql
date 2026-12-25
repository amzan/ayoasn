-- Meowi Quest: schema game. Semua akses lewat server dengan role game_server.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'game_server') then
    create role game_server nologin; -- login & password diatur di luar migration
  end if;
end $$;

create schema game;
revoke all on schema game from public;
grant usage on schema game to game_server;

create table game.config (
  id                      boolean primary key default true check (id),
  place_count             int not null default 5     check (place_count between 1 and 55),
  question_seconds        int not null default 20    check (question_seconds between 5 and 600),
  load_wait_text_ms       int not null default 3000  check (load_wait_text_ms between 0 and 60000),
  load_wait_image_ms      int not null default 10000 check (load_wait_image_ms between 0 and 60000),
  answer_grace_ms         int not null default 1000  check (answer_grace_ms between 0 and 5000),
  hearts                  int not null default 7     check (hearts between 1 and 20),
  coins_per_correct       int not null default 10    check (coins_per_correct between 1 and 100),
  daily_session_limit     int not null default 3     check (daily_session_limit between 1 and 1000),
  inactive_hours          int not null default 24    check (inactive_hours between 1 and 720),
  voucher_min_coins       int not null default 100   check (voucher_min_coins >= 10),
  voucher_valid_hours     int not null default 24    check (voucher_valid_hours between 1 and 8760),
  voucher_max_discount    int not null default 26950 check (voucher_max_discount >= 0),
  voucher_min_transaction int not null default 5000  check (voucher_min_transaction >= 0),
  updated_at              timestamptz not null default now()
);

create table game.places (
  id         int generated always as identity primary key,
  slug       text not null unique,
  name       text not null,
  zone       text not null,
  sort_order int not null unique,
  map_x      real not null, -- satuan petak
  map_y      real not null
);

create table game.sessions (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references auth.users (id) on delete cascade,
  status            text not null default 'active' check (status in ('active', 'ended')),
  end_reason        text check (end_reason in ('hearts', 'completed', 'quit', 'inactive')),
  coins             int not null default 0 check (coins >= 0),
  hearts            int not null check (hearts >= 0),
  place_total       int not null check (place_total > 0),
  config            jsonb not null, -- salinan config saat sesi dimulai
  started_at        timestamptz not null,
  last_activity_at  timestamptz not null,
  voucher_locked_at timestamptz,
  ended_at          timestamptz,
  check ((status = 'ended') = (ended_at is not null and end_reason is not null))
);
create unique index sessions_one_active_idx on game.sessions (user_id) where status = 'active';
create index sessions_user_idx on game.sessions (user_id, started_at desc);

create table game.attempts (
  id               uuid primary key default gen_random_uuid(),
  session_id       uuid not null references game.sessions (id) on delete cascade,
  user_id          uuid not null references auth.users (id) on delete cascade,
  place_id         int not null references game.places (id),
  question_id      uuid not null, -- public.questions.id; sengaja tanpa FK agar admin AyoASN tetap bebas menghapus soal
  status           text not null default 'active' check (status in ('active', 'correct', 'wrong', 'timeout', 'void')),
  opened_at        timestamptz not null,
  load_deadline_at timestamptz not null,
  started_at       timestamptz, -- null = pemain belum memberi tanda siap
  deadline_at      timestamptz not null,
  selected_label   char(1),
  settled_at       timestamptz,
  review_seen      boolean not null default false,
  check ((status = 'active') = (settled_at is null))
);
create unique index attempts_one_active_idx on game.attempts (session_id) where status = 'active';
create unique index attempts_place_once_idx on game.attempts (session_id, place_id) where status <> 'void';
create unique index attempts_question_once_idx on game.attempts (session_id, question_id);
create index attempts_seen_idx on game.attempts (user_id, question_id);

create table game.vouchers (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null unique references auth.users (id) on delete cascade, -- 1 akun 1 voucher selamanya
  session_id       uuid not null unique references game.sessions (id) on delete cascade,
  code             text not null unique check (code ~ '^MEOWIGAME-[A-Z0-9]{8}$'),
  discount_percent int not null check (discount_percent between 1 and 100),
  max_discount     int not null,
  min_transaction  int not null,
  issued_at        timestamptz not null,
  expires_at       timestamptz not null check (expires_at > issued_at),
  used_at          timestamptz
);

create table game.event_logs (
  id         bigint generated always as identity primary key,
  user_id    uuid,
  kind       text not null,
  detail     jsonb not null default '{}',
  created_at timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['config', 'places', 'sessions', 'attempts', 'vouchers', 'event_logs'] loop
    execute format('alter table game.%I enable row level security', t);
    execute format('create policy "game_server" on game.%I for all to game_server using (true) with check (true)', t);
  end loop;
end $$;

grant select on game.config, game.places to game_server;
grant select, insert, update on game.sessions, game.attempts to game_server;
grant select, insert on game.vouchers, game.event_logs to game_server;

insert into game.places (slug, name, zone, sort_order, map_x, map_y) values
  ('balai-kota',     'Balai Kota Catilian',  'Balai Kota', 1, 10,   5),
  ('alun-alun',      'Alun-Alun',            'Balai Kota', 2, 10,  12.5),
  ('kantor-pos',     'Kantor Pos',           'Balai Kota', 3,  4,   9.5),
  ('catatan-sipil',  'Kantor Catatan Sipil', 'Balai Kota', 4, 16,   9.5),
  ('gedung-arsip',   'Gedung Arsip',         'Balai Kota', 5,  4.5, 18);

-- Tahap 1: 5 tempat berarti maksimal 50 coin, jadi batas voucher diturunkan agar bisa dites.
insert into game.config (place_count, voucher_min_coins) values (5, 30);
