-- Rilis awal tanpa voucher: kodenya belum bisa dipakai di halaman bayar AyoASN (docs/INTEGRASI.md bagian 6).
-- Menyalakan lagi: update game.config set vouchers_enabled = true; berlaku untuk permainan baru.
alter table game.config add column vouchers_enabled boolean not null default false;
