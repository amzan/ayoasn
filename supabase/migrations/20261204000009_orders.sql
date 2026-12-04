-- =============================================================================
-- AyoASN — Pembelian paket premium (QRIS via Mayar)
-- Alur: create_order (peserta) → payment request Mayar → status dicek ke API Mayar →
-- fulfill_order (service_role) → package_access tanpa kedaluwarsa. Harga selalu dari packages.price.
-- =============================================================================

create table public.orders (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  package_id uuid not null references public.packages(id) on delete restrict,
  amount     int not null check (amount > 0),
  status     text not null default 'pending' check (status in ('pending', 'paid')),
  mayar_id   text unique, -- id payment request Mayar, diisi server setelah dibuat
  paid_at    timestamptz,
  created_at timestamptz not null default now()
);
create index orders_user_idx on public.orders (user_id, created_at desc);

alter table public.orders enable row level security;
create policy "orders: baca milik sendiri" on public.orders
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

-- Tanpa hak tulis untuk peserta: order dibuat lewat create_order, dilunasi lewat fulfill_order.
grant select on public.orders to authenticated;
grant all on public.orders to service_role;

-- Peserta membuat order untuk paket premium yang belum dimilikinya.
create or replace function public.create_order(p_package_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_pkg record;
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;
  select id, title, price into v_pkg
  from public.packages
  where id = p_package_id and is_published and is_premium and coalesce(price, 0) > 0;
  if not found then
    raise exception 'NOT_FOR_SALE';
  end if;
  if exists (
    select 1 from public.package_access
    where user_id = v_uid and package_id = p_package_id and (expires_at is null or expires_at > now())
  ) then
    raise exception 'ALREADY_OWNED';
  end if;
  insert into public.orders (user_id, package_id, amount)
  values (v_uid, p_package_id, v_pkg.price)
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'amount', v_pkg.price, 'title', v_pkg.title);
end;
$$;

-- Dipanggil server (service_role) setelah API Mayar menyatakan lunas. Idempoten.
create or replace function public.fulfill_order(p_order_id uuid, p_amount int)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'ORDER_NOT_FOUND';
  end if;
  if v_order.status = 'paid' then
    return;
  end if;
  if v_order.amount <> p_amount then
    raise exception 'AMOUNT_MISMATCH';
  end if;
  update public.orders set status = 'paid', paid_at = now() where id = p_order_id;
  insert into public.package_access (user_id, package_id, granted_by, granted_at, expires_at)
  values (v_order.user_id, v_order.package_id, null, now(), null)
  on conflict (user_id, package_id) do update
    set granted_by = null, granted_at = excluded.granted_at, expires_at = null;
end;
$$;

revoke execute on function public.create_order(uuid) from public, anon;
grant execute on function public.create_order(uuid) to authenticated;
revoke execute on function public.fulfill_order(uuid, int) from public, anon, authenticated;
grant execute on function public.fulfill_order(uuid, int) to service_role;
