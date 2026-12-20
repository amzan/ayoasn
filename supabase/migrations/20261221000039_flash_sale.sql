-- =============================================================================
-- AyoASN — Pengaturan Flash Sale (diskon persentase + batas waktu) di app_settings
-- dan pemotongan otomatis di create_order.
-- =============================================================================

alter table public.app_settings
  add column if not exists flash_sale_active boolean not null default false,
  add column if not exists flash_sale_title text not null default 'Flash Sale',
  add column if not exists flash_sale_discount_percent int not null default 0
    check (flash_sale_discount_percent between 0 and 90),
  add column if not exists flash_sale_starts_at timestamptz,
  add column if not exists flash_sale_ends_at timestamptz;

-- Persentase diskon flash sale yang sedang aktif (0 jika nonaktif/belum mulai/kedaluwarsa).
create or replace function public._flash_sale_discount()
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (
      select flash_sale_discount_percent
      from public.app_settings
      where id = true
        and flash_sale_active = true
        and flash_sale_discount_percent > 0
        and flash_sale_ends_at is not null
        and now() < flash_sale_ends_at
        and (flash_sale_starts_at is null or now() >= flash_sale_starts_at)
    ),
    0
  );
$$;

revoke execute on function public._flash_sale_discount() from public;

-- ---------- create_order: terapkan diskon terbesar antara event & flash sale ----------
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
  v_pct   int := 0;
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

  -- Ambil persentase diskon terbesar antara diskon acara (Tryout Akbar) dan Flash Sale.
  v_pct := greatest(public._event_discount(v_uid), public._flash_sale_discount());
  v_cut := (v_price * v_pct + 50) / 100;
  v_price := greatest(1000, v_price - v_cut);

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

-- ---------- Admin: simpan pengaturan Flash Sale ----------
create or replace function public.admin_save_flash_sale(
  p_active boolean,
  p_title text,
  p_discount_percent int,
  p_starts_at timestamptz default null,
  p_ends_at timestamptz default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_title text := coalesce(nullif(trim(p_title), ''), 'Flash Sale');
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  if p_discount_percent is null or p_discount_percent < 0 or p_discount_percent > 90 then
    raise exception 'INVALID_FLASH_SALE_DATA';
  end if;
  if length(v_title) > 80 then
    raise exception 'INVALID_FLASH_SALE_DATA';
  end if;
  if p_active then
    if p_discount_percent <= 0 or p_ends_at is null then
      raise exception 'INVALID_FLASH_SALE_DATA';
    end if;
    if p_starts_at is not null and p_ends_at <= p_starts_at then
      raise exception 'INVALID_FLASH_SALE_DATA';
    end if;
  end if;

  update public.app_settings set
    flash_sale_active = p_active,
    flash_sale_title = v_title,
    flash_sale_discount_percent = p_discount_percent,
    flash_sale_starts_at = p_starts_at,
    flash_sale_ends_at = p_ends_at
  where id = true;
end;
$$;

revoke execute on function public.admin_save_flash_sale(boolean, text, int, timestamptz, timestamptz) from public;
grant execute on function public.admin_save_flash_sale(boolean, text, int, timestamptz, timestamptz) to authenticated;
