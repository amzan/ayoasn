-- =============================================================================
-- AyoASN — Pembayaran QRIS manual + notifikasi peserta
-- Alur: create_order → peserta membayar lewat QRIS statis → confirm_payment (peserta menekan
-- "Konfirmasi pembayaran") → admin memeriksa mutasi lalu admin_approve_order (akses dibuka lewat
-- fulfill_order) atau admin_reject_order. Setiap perubahan order membuat notifikasi untuk pemiliknya.
-- =============================================================================

-- ---------- Order: waktu konfirmasi peserta + status ditolak ----------
alter table public.orders add column confirmed_at timestamptz;
alter table public.orders drop constraint orders_status_check;
alter table public.orders add constraint orders_status_check check (status in ('pending', 'paid', 'rejected'));
create index orders_awaiting_idx on public.orders (confirmed_at) where status = 'pending' and confirmed_at is not null;

-- ---------- Notifikasi ----------
create table public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  title      text not null,
  body       text not null,
  href       text,
  read_at    timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;

alter table public.notifications enable row level security;
create policy "notifications: baca milik sendiri" on public.notifications
  for select to authenticated using (user_id = (select auth.uid()));
-- Ditulis oleh trigger & RPC (security definer); peserta hanya membaca dan menandai dibaca.
grant select on public.notifications to authenticated;
grant all on public.notifications to service_role;

create or replace function public.mark_notifications_read()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.notifications set read_at = now()
  where user_id = (select auth.uid()) and read_at is null;
$$;
revoke execute on function public.mark_notifications_read() from public, anon;
grant execute on function public.mark_notifications_read() to authenticated;

-- Notifikasi otomatis dari perubahan order (berlaku juga untuk pelunasan lewat jalur lain).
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
    v_body := format('Selesaikan pembayaran %s sebesar %s lewat QRIS, lalu tekan "Konfirmasi pembayaran".', v_item, v_price);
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
  return new;
end;
$$;
revoke execute on function public._notify_order() from public, anon, authenticated;

create trigger orders_notify
  after insert or update of status, confirmed_at on public.orders
  for each row execute function public._notify_order();

-- ---------- Peserta: konfirmasi sudah membayar ----------
create or replace function public.confirm_payment(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;
  update public.orders set confirmed_at = now()
  where id = p_order_id and user_id = v_uid and status = 'pending' and confirmed_at is null;
  if not found and not exists (
    select 1 from public.orders where id = p_order_id and user_id = v_uid and status = 'pending'
  ) then
    raise exception 'ORDER_NOT_PENDING';
  end if;
end;
$$;
revoke execute on function public.confirm_payment(uuid) from public, anon;
grant execute on function public.confirm_payment(uuid) to authenticated;

-- ---------- Admin: verifikasi manual ----------
create or replace function public.admin_approve_order(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  select * into v_order from public.orders where id = p_order_id;
  if not found then
    raise exception 'ORDER_NOT_FOUND';
  end if;
  if v_order.status = 'rejected' then
    -- Ternyata sudah membayar: buka kembali lalu lunasi.
    update public.orders set status = 'pending' where id = p_order_id;
  end if;
  perform public.fulfill_order(p_order_id, v_order.amount);
end;
$$;

create or replace function public.admin_reject_order(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  update public.orders set status = 'rejected' where id = p_order_id and status = 'pending';
  if not found then
    raise exception 'ORDER_NOT_PENDING';
  end if;
end;
$$;

revoke execute on function public.admin_approve_order(uuid) from public, anon;
grant execute on function public.admin_approve_order(uuid) to authenticated;
revoke execute on function public.admin_reject_order(uuid) from public, anon;
grant execute on function public.admin_reject_order(uuid) to authenticated;

-- Daftar transaksi admin: + confirmed_at; yang menunggu verifikasi tampil paling atas.
create or replace function public.admin_list_orders(p_search text default null, p_limit int default 30, p_offset int default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_q     text := nullif(trim(coalesce(p_search, '')), '');
  v_limit int := greatest(1, least(coalesce(p_limit, 30), 100));
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;

  return (
    with matched as (
      select o.id, o.amount, o.status, o.created_at, o.paid_at, o.confirmed_at,
             coalesce(pk.title, b.title) as item, (o.bundle_id is not null) as is_bundle,
             u.email, pr.full_name,
             (o.status = 'pending' and o.confirmed_at is not null) as awaiting
      from public.orders o
      join auth.users u on u.id = o.user_id
      left join public.profiles pr on pr.id = o.user_id
      left join public.packages pk on pk.id = o.package_id
      left join public.bundles b on b.id = o.bundle_id
      where v_q is null
         or u.email ilike '%' || v_q || '%'
         or pr.full_name ilike '%' || v_q || '%'
         or o.id::text = v_q
         or upper(left(o.id::text, 8)) = upper(v_q)
    )
    select jsonb_build_object(
      'total', (select count(*) from matched),
      'awaiting', (select count(*) from matched where awaiting),
      'paid_total', (select coalesce(sum(amount), 0) from matched where status = 'paid'),
      'orders', coalesce((
        -- Menunggu verifikasi (konfirmasi terlama dulu), lalu sisanya terbaru dulu.
        select jsonb_agg(to_jsonb(m) - 'rn' order by m.rn)
        from (
          select *, row_number() over (
            order by awaiting desc, (case when awaiting then confirmed_at end) asc nulls last, created_at desc
          ) as rn
          from matched
          order by rn
          limit v_limit offset greatest(coalesce(p_offset, 0), 0)
        ) m
      ), '[]'::jsonb)
    )
  );
end;
$$;
