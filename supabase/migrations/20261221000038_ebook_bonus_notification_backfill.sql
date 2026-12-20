-- =============================================================================
-- AyoASN — Backfill notifikasi bonus gratis Catatan Belajar SKD 2027 untuk
-- user yang sudah menyelesaikan transaksi (status = 'paid') sebelum fitur ini rilis.
-- =============================================================================

insert into public.notifications (user_id, title, body, href)
select distinct
  o.user_id,
  'Bonus Gratis: Catatan Belajar SKD 2027',
  'Transaksimu selesai! Klik notifikasi ini untuk mengunduh Ebook Catatan Belajar SKD 2027 secara gratis.',
  '/api/ebook/catatan-skd-2027'
from public.orders o
where o.status = 'paid'
  and not exists (
    select 1
    from public.notifications n
    where n.user_id = o.user_id
      and n.href = '/api/ebook/catatan-skd-2027'
  );
