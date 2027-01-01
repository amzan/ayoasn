-- =============================================================================
-- AyoASN — Harga Early Bird terjadwal pada bundel & kuota Batch #3 Tryout Akbar.
-- * bundles.early_bird_price + early_bird_until: harga early bird berlaku sampai
--   early_bird_until, lalu otomatis kembali ke bundles.price (harga normal).
-- * Paket Tryout Hemat: early bird Rp15.000 s.d. 2 Jan 2027 23:59:59 WIB,
--   otomatis menjadi Rp25.000 mulai 3 Jan 2027 00:00:00 WIB.
-- * Tryout Akbar Batch #3: kuota pendaftar diatur menjadi 50 peserta.
-- =============================================================================

alter table public.bundles
  add column if not exists early_bird_price int check (early_bird_price is null or early_bird_price >= 1000),
  add column if not exists early_bird_until timestamptz;

update public.bundles
set price            = 25000,
    early_bird_price = 15000,
    early_bird_until = '2027-01-02 23:59:59+07'::timestamptz
where id = '30000000-0000-4000-8000-000000000002';

update public.events
set quota = greatest(50, (select count(*) from public.event_registrations where event_id = 'toakbar-batch-3')::int)
where id = 'toakbar-batch-3';

create or replace function public._effective_bundle_price(
  p_price            int,
  p_early_bird_price int,
  p_early_bird_until timestamptz
)
returns int
language sql
stable
set search_path = ''
as $$
  select case
    when p_early_bird_price is not null
     and p_early_bird_until is not null
     and now() <= p_early_bird_until
    then p_early_bird_price
    else p_price
  end;
$$;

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
    select title,
           public._effective_bundle_price(price, early_bird_price, early_bird_until),
           grants_new_packages
    into v_title, v_price, v_grants_new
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
    -- Paket hemat: tolak bila semua isinya sudah terbuka; boleh dibeli lagi setelah isinya diganti,
    -- atau bila bundel ini masih diperlukan untuk ikut Tryout Akbar.
    elsif not exists (
      select 1 from public.bundle_packages bp
      where bp.bundle_id = p_bundle_id and not exists (
        select 1 from public.package_access pa
        where pa.user_id = v_uid and pa.package_id = bp.package_id and (pa.expires_at is null or pa.expires_at > now())
      )
    ) and (
      public._owns_bundle(v_uid, p_bundle_id) -- pemilik bundel tinggal mendaftar di halaman acara
      or not exists (
        select 1 from public.bundle_events be
        join public.events e on e.id = be.event_id
        where be.bundle_id = p_bundle_id and e.bundle_only and now() < e.ends_at
          and not exists (
            select 1 from public.event_registrations er where er.event_id = e.id and er.user_id = v_uid
          )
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

create or replace function public.admin_save_bundle_early_bird(
  p_bundle_id        uuid,
  p_regular_price    int,
  p_early_bird_price int default null,
  p_early_bird_until timestamptz default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  if not exists (select 1 from public.bundles where id = p_bundle_id) then
    raise exception 'NOT_FOR_SALE';
  end if;
  if p_regular_price is null or p_regular_price < 1000 then
    raise exception 'INVALID_PACKAGE_DATA' using detail = 'Harga normal minimal Rp1.000.';
  end if;
  if p_early_bird_price is not null and p_early_bird_price < 1000 then
    raise exception 'INVALID_PACKAGE_DATA' using detail = 'Harga early bird minimal Rp1.000.';
  end if;
  if p_early_bird_price is not null and p_early_bird_until is null then
    raise exception 'INVALID_PACKAGE_DATA' using detail = 'Isi tanggal dan jam batas berlaku early bird.';
  end if;

  update public.bundles
  set price            = p_regular_price,
      early_bird_price = p_early_bird_price,
      early_bird_until = case when p_early_bird_price is not null then p_early_bird_until else null end
  where id = p_bundle_id;
end;
$$;
revoke execute on function public.admin_save_bundle_early_bird(uuid, int, int, timestamptz) from public, anon;
grant execute on function public.admin_save_bundle_early_bird(uuid, int, int, timestamptz) to authenticated;
