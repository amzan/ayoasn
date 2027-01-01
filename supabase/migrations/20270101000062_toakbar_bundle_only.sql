-- =============================================================================
-- AyoASN — Tryout Akbar khusus pembeli bundel (mulai Batch #3).
-- * events.bundle_only: pendaftaran gratis ditutup; peserta harus membeli bundel yang terhubung
--   lewat bundle_events (Paket Hemat Tryout). Pembeli terdaftar otomatis saat lunas (migrasi 061).
-- * register_event: pada acara bundle_only hanya untuk yang sudah membeli bundelnya.
-- * create_order: paket hemat tetap bisa dibeli walau isinya sudah terbuka semua, bila diperlukan untuk acara.
-- * Batch berikutnya mewarisi pengaturan ini.
-- =============================================================================

alter table public.events add column bundle_only boolean not null default false;

update public.events set bundle_only = true where id = 'toakbar-batch-3';
insert into public.bundle_events (bundle_id, event_id)
select b.id, e.id from public.bundles b, public.events e
where b.id = '30000000-0000-4000-8000-000000000002' and e.id = 'toakbar-batch-3'
on conflict do nothing;

create or replace function public.register_event(p_event_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_event public.events;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;
  -- Kunci baris acara: pendaftaran bersamaan tidak bisa melewati kuota.
  select * into v_event from public.events where id = p_event_id for update;
  if not found then
    raise exception 'EVENT_NOT_FOUND';
  end if;
  if exists (select 1 from public.event_registrations where event_id = p_event_id and user_id = v_uid) then
    return;
  end if;
  if now() >= v_event.ends_at then
    raise exception 'EVENT_CLOSED';
  end if;
  if v_event.bundle_only then
    -- Pembeli bundel (mis. yang membeli sebelum batch ini dipilih) selalu mendapat kursi.
    if not exists (
      select 1 from public.orders o
      join public.bundle_events be on be.bundle_id = o.bundle_id
      where be.event_id = p_event_id and o.user_id = v_uid and o.status = 'paid'
    ) then
      raise exception 'EVENT_BUNDLE_REQUIRED';
    end if;
    insert into public.event_registrations (event_id, user_id) values (p_event_id, v_uid);
    update public.events
    set quota = greatest(quota, (select count(*) from public.event_registrations where event_id = p_event_id)::int)
    where id = p_event_id;
    return;
  end if;
  if (select count(*) from public.event_registrations where event_id = p_event_id) >= v_event.quota then
    raise exception 'EVENT_FULL';
  end if;
  insert into public.event_registrations (event_id, user_id) values (p_event_id, v_uid);
end;
$$;

drop function public.admin_save_event(text, timestamptz, timestamptz, int, int, timestamptz);
create or replace function public.admin_save_event(
  p_id               text,
  p_starts_at        timestamptz,
  p_ends_at          timestamptz,
  p_quota            int,
  p_discount_percent int,
  p_discount_until   timestamptz,
  p_bundle_only      boolean default null -- null = tidak diubah
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_registered int;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  if not exists (select 1 from public.events where id = p_id) then
    raise exception 'EVENT_NOT_FOUND';
  end if;
  if p_starts_at is null or p_ends_at is null or p_ends_at <= p_starts_at then
    raise exception 'INVALID_EVENT_DATA' using detail = 'Jam tutup harus setelah jam buka.';
  end if;
  select count(*) into v_registered from public.event_registrations where event_id = p_id;
  if p_quota is null or p_quota < 1 or p_quota < v_registered then
    raise exception 'INVALID_EVENT_DATA'
      using detail = format('Kuota minimal 1 dan tidak boleh kurang dari peserta yang sudah terdaftar (%s).', v_registered);
  end if;
  if p_discount_percent is null or p_discount_percent not between 0 and 90 then
    raise exception 'INVALID_EVENT_DATA' using detail = 'Diskon harus 0–90%.';
  end if;
  if p_discount_percent > 0 and (p_discount_until is null or p_discount_until <= p_ends_at) then
    raise exception 'INVALID_EVENT_DATA' using detail = 'Batas berlaku diskon harus setelah acara ditutup.';
  end if;

  update public.events set
    starts_at        = p_starts_at,
    ends_at          = p_ends_at,
    quota            = p_quota,
    discount_percent = p_discount_percent,
    discount_until   = case when p_discount_percent > 0 then p_discount_until end,
    bundle_only      = coalesce(p_bundle_only, bundle_only)
  where id = p_id;
end;
$$;
revoke execute on function public.admin_save_event(text, timestamptz, timestamptz, int, int, timestamptz, boolean) from public, anon;
grant execute on function public.admin_save_event(text, timestamptz, timestamptz, int, int, timestamptz, boolean) to authenticated;

create or replace function public.admin_create_next_toakbar_batch()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_last           public.events;
  v_next           int;
  v_id             text;
  v_slug           text;
  v_title          text;
  v_starts_at      timestamptz;
  v_ends_at        timestamptz;
  v_quota          int;
  v_discount       int;
  v_discount_until timestamptz;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;

  select * into v_last
  from public.events
  where series = 'toakbar'
  order by batch_number desc
  limit 1;

  v_next := coalesce(v_last.batch_number, 0) + 1;
  v_id := 'toakbar-batch-' || v_next;
  v_slug := 'tryout-akbar-batch-' || v_next;
  v_title := 'Tryout Akbar Batch #' || v_next;

  -- Jadwal bawaan: 7 hari ke depan pukul 15.00–20.00 WIB (bisa langsung diubah admin).
  v_starts_at := ((date_trunc('day', now() at time zone 'Asia/Jakarta') + interval '7 days' + interval '15 hours')
    at time zone 'Asia/Jakarta');
  v_ends_at := v_starts_at + interval '5 hours';
  v_quota := coalesce(v_last.quota, 500);
  v_discount := coalesce(v_last.discount_percent, 10);
  v_discount_until := case when v_discount > 0 then v_ends_at + interval '7 days' else null end;

  insert into public.events (
    id, title, package_slug, starts_at, ends_at, quota, discount_percent, discount_until, series, batch_number, bundle_only
  ) values (
    v_id, v_title, v_slug, v_starts_at, v_ends_at, v_quota, v_discount, v_discount_until, 'toakbar', v_next,
    coalesce(v_last.bundle_only, false)
  );
  -- Khusus pembeli bundel: bundel yang sama berlaku juga untuk batch baru.
  if v_last.bundle_only then
    insert into public.bundle_events (bundle_id, event_id)
    select bundle_id, v_id from public.bundle_events where event_id = v_last.id;
  end if;

  return jsonb_build_object(
    'id', v_id,
    'batch_number', v_next,
    'title', v_title,
    'package_slug', v_slug
  );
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
