-- =============================================================================
-- AyoASN — Notifikasi bonus gratis Catatan Belajar SKD 2027 setelah transaksi
-- pertama selesai dibayar (status = 'paid').
-- =============================================================================

create or replace function public._notify_order()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item  text;
  v_price text := 'Rp' || replace(to_char(new.amount, 'FM999,999,999'), ',', '.');
  v_title text;
  v_body  text;
begin
  select coalesce(
    (select title from public.bundles where id = new.bundle_id),
    (select title from public.packages where id = new.package_id),
    'Paket tryout'
  ) into v_item;

  if tg_op = 'INSERT' then
    v_title := 'Pesanan dibuat';
    v_body := format('Selesaikan pembayaran %s sebesar %s di halaman pembayaran.', v_item, v_price);
  elsif new.status = 'paid' and old.status <> 'paid' then
    v_title := 'Pembayaran berhasil diverifikasi';
    v_body := format('%s sudah aktif di akunmu. Selamat belajar!', v_item);
  elsif new.status = 'rejected' and old.status <> 'rejected' then
    v_title := 'Pembayaran belum kami terima';
    v_body := format('Pembayaran %s (%s) tidak ditemukan sehingga pesanan dibatalkan. Hubungi admin bila kamu sudah membayar.', v_item, v_price);
  elsif new.confirmed_at is not null and old.confirmed_at is null then
    v_title := 'Konfirmasi pembayaran diterima';
    v_body := format('Admin sedang memeriksa pembayaran %s (%s). Akses dibuka paling lambat 1×24 jam.', v_item, v_price);
  else
    return new;
  end if;

  insert into public.notifications (user_id, title, body, href)
  values (new.user_id, v_title, v_body, '/bayar/' || new.id);

  -- Setelah transaksi lunas, kirim notifikasi baru untuk mengunduh Ebook Catatan Belajar SKD 2027 gratis.
  if new.status = 'paid' and old.status <> 'paid'
    and not exists (
      select 1 from public.notifications
      where user_id = new.user_id and href = '/api/ebook/catatan-skd-2027'
    )
  then
    insert into public.notifications (user_id, title, body, href)
    values (
      new.user_id,
      'Bonus Gratis: Catatan Belajar SKD 2027',
      'Transaksimu selesai! Klik notifikasi ini untuk mengunduh Ebook Catatan Belajar SKD 2027 secara gratis.',
      '/api/ebook/catatan-skd-2027'
    );
  end if;

  return new;
end;
$$;
