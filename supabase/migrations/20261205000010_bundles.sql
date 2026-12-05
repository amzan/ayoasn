-- =============================================================================
-- AyoASN — Paket bundel ("Paket TryOut Rp49.000") + order untuk bundel
-- Admin memilih tryout yang masuk bundel. Membeli bundel = akses seumur hidup ke semua tryout di
-- dalamnya, termasuk yang ditambahkan admin belakangan (diberikan saat admin menyimpan bundel).
-- Paket premium satuan (packages.price) tetap bisa dibeli terpisah.
-- =============================================================================

create table public.bundles (
  id         uuid primary key default gen_random_uuid(),
  title      text not null,
  price      int not null check (price > 0),
  is_active  boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger bundles_updated_at before update on public.bundles
  for each row execute function public.set_updated_at();

create table public.bundle_packages (
  bundle_id  uuid not null references public.bundles (id) on delete cascade,
  package_id uuid not null references public.packages (id) on delete cascade,
  primary key (bundle_id, package_id)
);
create index bundle_packages_package_idx on public.bundle_packages (package_id);

-- Bundel bawaan (satu-satunya yang dipakai aplikasi saat ini).
insert into public.bundles (id, title, price)
values ('30000000-0000-4000-8000-000000000001', 'Paket TryOut', 49000)
on conflict (id) do nothing;

alter table public.bundles enable row level security;
alter table public.bundle_packages enable row level security;
create policy "bundles: baca yang aktif" on public.bundles
  for select to anon, authenticated
  using (is_active or (select public.is_admin()));
create policy "bundle_packages: baca semua" on public.bundle_packages
  for select to anon, authenticated using (true);
-- Admin menulis lewat admin_save_bundle.
grant select on public.bundles, public.bundle_packages to anon, authenticated;
grant all on public.bundles, public.bundle_packages to service_role;

-- ---------- Order: paket satuan ATAU bundel ----------
alter table public.orders alter column package_id drop not null;
alter table public.orders add column bundle_id uuid references public.bundles (id) on delete restrict;
alter table public.orders add constraint orders_one_item check ((package_id is null) <> (bundle_id is null));

-- Pemilik bundel = punya order bundel yang lunas.
create or replace function public._owns_bundle(p_user_id uuid, p_bundle_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.orders
    where user_id = p_user_id and bundle_id = p_bundle_id and status = 'paid'
  );
$$;
revoke execute on function public._owns_bundle(uuid, uuid) from public, anon, authenticated;

drop function public.create_order(uuid);

-- Buat order untuk paket premium ATAU bundel. Harga selalu dari database.
-- Order pending yang sama (≤ 1 hari, harga masih sama) dipakai ulang agar klik berulang tidak menumpuk.
create or replace function public.create_order(p_package_id uuid default null, p_bundle_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_title text;
  v_price int;
  v_id    uuid;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;
  if (p_package_id is null) = (p_bundle_id is null) then
    raise exception 'NOT_FOR_SALE';
  end if;

  if p_package_id is not null then
    select title, price into v_title, v_price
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
  else
    select title, price into v_title, v_price
    from public.bundles
    where id = p_bundle_id and is_active;
    if not found then
      raise exception 'NOT_FOR_SALE';
    end if;
    if public._owns_bundle(v_uid, p_bundle_id) then
      raise exception 'ALREADY_OWNED';
    end if;
  end if;

  select id into v_id
  from public.orders
  where user_id = v_uid and status = 'pending' and amount = v_price
    and package_id is not distinct from p_package_id and bundle_id is not distinct from p_bundle_id
    and created_at > now() - interval '1 day'
  order by created_at desc
  limit 1;
  if v_id is null then
    insert into public.orders (user_id, package_id, bundle_id, amount)
    values (v_uid, p_package_id, p_bundle_id, v_price)
    returning id into v_id;
  end if;
  return jsonb_build_object('id', v_id, 'amount', v_price, 'title', v_title);
end;
$$;

-- Dipanggil server (service_role) setelah pembayaran dinyatakan lunas. Idempoten.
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
  select v_order.user_id, x.package_id, null, now(), null
  from (
    select v_order.package_id as package_id where v_order.package_id is not null
    union
    select bp.package_id from public.bundle_packages bp where bp.bundle_id = v_order.bundle_id
  ) x
  on conflict (user_id, package_id) do update
    set granted_by = null, granted_at = excluded.granted_at, expires_at = null;
end;
$$;

revoke execute on function public.create_order(uuid, uuid) from public, anon;
grant execute on function public.create_order(uuid, uuid) to authenticated;
revoke execute on function public.fulfill_order(uuid, int) from public, anon, authenticated;
grant execute on function public.fulfill_order(uuid, int) to service_role;

-- ---------- Admin ----------
-- Simpan harga & isi bundel. Tryout yang baru ditambahkan langsung terbuka untuk pemilik bundel.
create or replace function public.admin_save_bundle(p_bundle_id uuid, p_price int, p_package_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  if p_price is null or p_price <= 0 then
    raise exception 'INVALID_PACKAGE_DATA';
  end if;
  update public.bundles set price = p_price where id = p_bundle_id;
  if not found then
    raise exception 'PACKAGE_NOT_FOUND';
  end if;

  delete from public.bundle_packages
  where bundle_id = p_bundle_id and package_id <> all (coalesce(p_package_ids, '{}'));
  insert into public.bundle_packages (bundle_id, package_id)
  select p_bundle_id, p.id from public.packages p where p.id = any (coalesce(p_package_ids, '{}'))
  on conflict do nothing;

  insert into public.package_access (user_id, package_id, granted_by, granted_at, expires_at)
  select distinct o.user_id, bp.package_id, null::uuid, now(), null::timestamptz
  from public.orders o
  join public.bundle_packages bp on bp.bundle_id = o.bundle_id
  where o.bundle_id = p_bundle_id and o.status = 'paid'
  on conflict (user_id, package_id) do update set expires_at = null;
end;
$$;

-- Daftar transaksi untuk panel admin (dengan email & nama pembeli).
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
      select o.id, o.amount, o.status, o.created_at, o.paid_at,
             coalesce(pk.title, b.title) as item, (o.bundle_id is not null) as is_bundle,
             u.email, pr.full_name
      from public.orders o
      join auth.users u on u.id = o.user_id
      left join public.profiles pr on pr.id = o.user_id
      left join public.packages pk on pk.id = o.package_id
      left join public.bundles b on b.id = o.bundle_id
      where v_q is null
         or u.email ilike '%' || v_q || '%'
         or pr.full_name ilike '%' || v_q || '%'
         or o.id::text = v_q
    )
    select jsonb_build_object(
      'total', (select count(*) from matched),
      'paid_total', (select coalesce(sum(amount), 0) from matched where status = 'paid'),
      'orders', coalesce((
        select jsonb_agg(to_jsonb(m) order by m.created_at desc)
        from (select * from matched order by created_at desc limit v_limit offset greatest(coalesce(p_offset, 0), 0)) m
      ), '[]'::jsonb)
    )
  );
end;
$$;

revoke execute on function public.admin_save_bundle(uuid, int, uuid[]) from public, anon;
grant execute on function public.admin_save_bundle(uuid, int, uuid[]) to authenticated;
revoke execute on function public.admin_list_orders(text, int, int) from public, anon;
grant execute on function public.admin_list_orders(text, int, int) to authenticated;
