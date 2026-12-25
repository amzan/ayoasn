-- Soal TKP ikut dimainkan. Tiap pilihan berbobot 1-5: bobot 5 = coin penuh, bobot 4 = coin sebagian, sisanya mengurangi heart.
alter table game.config
  add column tkp_max_questions    int not null default 15 check (tkp_max_questions between 0 and 55), -- 0 = tanpa TKP
  add column tkp_question_seconds int not null default 40 check (tkp_question_seconds between 5 and 600),
  add column tkp_partial_coins    int not null default 5  check (tkp_partial_coins between 0 and 100);

alter table game.attempts add column is_tkp boolean not null default false;
alter table game.attempts drop constraint attempts_status_check;
alter table game.attempts add constraint attempts_status_check
  check (status in ('active', 'correct', 'partial', 'wrong', 'timeout', 'void'));

-- Hanya untuk server game. Bobot adalah kunci jawaban TKP dan tidak dikirim ke browser sebelum soal dijawab.
grant select (weight) on public.question_options to game_server;
