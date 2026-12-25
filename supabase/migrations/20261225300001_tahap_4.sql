-- Query atau transaksi server game yang macet dihentikan, agar tidak menahan koneksi yang dipakai bersama AyoASN.
alter role game_server set statement_timeout = '10s';
alter role game_server set idle_in_transaction_session_timeout = '15s';

-- Soal bergambar tidak lagi dimainkan, jadi waktu tunggu gambar tidak dipakai.
alter table game.config drop column load_wait_image_ms;
