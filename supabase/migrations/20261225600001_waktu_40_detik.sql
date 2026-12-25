-- Waktu soal TWK/TIU disamakan dengan TKP: 40 detik. Berlaku untuk permainan baru.
alter table game.config alter column question_seconds set default 40;
update game.config set question_seconds = 40;
