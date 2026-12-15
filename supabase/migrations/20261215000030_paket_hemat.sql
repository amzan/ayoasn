-- =============================================================================
-- AyoASN — Paket Hemat Tryout (Rp35.000, 3 tryout premium): bundel kedua di samping Paket TryOut.
-- bundles.grants_new_packages:
--   true  (Paket TryOut) = tryout yang ditambahkan admin ikut terbuka bagi pembeli lama.
--   false (Paket Hemat)  = pembeli hanya mendapat isi bundel saat lunas; admin bebas mengganti isinya.
-- =============================================================================
alter table public.bundles add column grants_new_packages boolean not null default true;

insert into public.bundles (id, title, price, grants_new_packages)
values ('30000000-0000-4000-8000-000000000002', 'Paket Hemat Tryout', 35000, false)
on conflict (id) do nothing;

insert into public.bundle_packages (bundle_id, package_id)
select '30000000-0000-4000-8000-000000000002', id from public.packages
where slug in ('tryout-skd-3', 'tryout-skd-4', 'tryout-skd-5')
on conflict do nothing;

-- ---------- admin_save_bundle: pembeli lama hanya mendapat tambahan bila grants_new_packages ----------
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
    and (select grants_new_packages from public.bundles where id = p_bundle_id)
  on conflict (user_id, package_id) do update set expires_at = null;
end;
$$;

-- ---------- create_order: + aturan kepemilikan paket hemat ----------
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
  v_cut   int := 0;
  v_grants_new boolean;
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
    select title, price, grants_new_packages into v_title, v_price, v_grants_new
    from public.bundles
    where id = p_bundle_id and is_active;
    if not found then
      raise exception 'NOT_FOR_SALE';
    end if;
    if not exists (select 1 from public.bundle_packages where bundle_id = p_bundle_id) then
      raise exception 'NOT_FOR_SALE'; -- belum ada isinya
    end if;
    if v_grants_new then
      if public._owns_bundle(v_uid, p_bundle_id) then
        raise exception 'ALREADY_OWNED';
      end if;
    -- Paket hemat: tolak bila semua isinya sudah terbuka; boleh dibeli lagi setelah isinya diganti.
    elsif not exists (
      select 1 from public.bundle_packages bp
      where bp.bundle_id = p_bundle_id and not exists (
        select 1 from public.package_access pa
        where pa.user_id = v_uid and pa.package_id = bp.package_id and (pa.expires_at is null or pa.expires_at > now())
      )
    ) then
      raise exception 'ALREADY_OWNED';
    end if;
  end if;

  -- Diskon acara (mis. 10% setelah menyelesaikan Tryout Akbar) terpotong otomatis.
  v_cut := (v_price * public._event_discount(v_uid) + 50) / 100;
  v_price := v_price - v_cut;

  select id into v_id
  from public.orders
  where user_id = v_uid and status = 'pending' and amount = v_price
    and package_id is not distinct from p_package_id and bundle_id is not distinct from p_bundle_id
    and created_at > now() - interval '1 day'
  order by created_at desc
  limit 1;
  if v_id is null then
    insert into public.orders (user_id, package_id, bundle_id, amount, discount_amount)
    values (v_uid, p_package_id, p_bundle_id, v_price, v_cut)
    returning id into v_id;
  end if;
  return jsonb_build_object('id', v_id, 'amount', v_price, 'title', v_title, 'discount_amount', v_cut);
end;
$$;
