-- =============================================================================
-- AyoASN — Bundel (mis. Paket Hemat Tryout) sekaligus mendaftarkan pembeli ke Tryout Akbar.
-- * bundle_events: batch Tryout Akbar yang dipilih admin untuk setiap bundel.
-- * Saat order bundel lunas, pembeli otomatis terdaftar di batch itu selama acaranya belum berakhir.
--   Pembeli sudah membayar, jadi kuota penuh tidak menolaknya: kuota naik mengikuti jumlah peserta.
-- * Yang dipakai adalah pilihan admin saat order lunas; pembeli lama tidak ikut didaftarkan.
-- =============================================================================

create table public.bundle_events (
  bundle_id uuid not null references public.bundles (id) on delete cascade,
  event_id  text not null references public.events (id) on delete cascade,
  primary key (bundle_id, event_id)
);
create index bundle_events_event_idx on public.bundle_events (event_id);

alter table public.bundle_events enable row level security;
create policy "bundle_events: baca semua" on public.bundle_events
  for select to anon, authenticated using (true);
-- Admin menulis lewat admin_save_bundle.
grant select on public.bundle_events to anon, authenticated;
grant all on public.bundle_events to service_role;

-- ---------- Order bundel lunas → daftar ke Tryout Akbar ----------
create or replace function public._register_bundle_events()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event_id text;
begin
  -- Kunci baris acara seperti register_event agar hitungan kuota tidak berpacu.
  for v_event_id in
    select e.id
    from public.events e
    join public.bundle_events be on be.event_id = e.id
    where be.bundle_id = new.bundle_id and now() < e.ends_at
    order by e.id
    for update of e
  loop
    insert into public.event_registrations (event_id, user_id)
    values (v_event_id, new.user_id)
    on conflict do nothing;
    update public.events
    set quota = greatest(quota, (select count(*) from public.event_registrations where event_id = v_event_id)::int)
    where id = v_event_id;
  end loop;
  return null;
end;
$$;
revoke execute on function public._register_bundle_events() from public, anon, authenticated;

create trigger orders_register_bundle_events
  after update of status on public.orders
  for each row
  when (new.status = 'paid' and old.status is distinct from 'paid' and new.bundle_id is not null)
  execute function public._register_bundle_events();

-- ---------- admin_save_bundle: + pilihan Tryout Akbar ----------
drop function public.admin_save_bundle(uuid, text, text, integer, uuid[], boolean, boolean);

create or replace function public.admin_save_bundle(
  p_bundle_id           uuid,
  p_title               text,
  p_description         text,
  p_price               integer,
  p_package_ids         uuid[],
  p_is_active           boolean default true,
  p_grants_new_packages boolean default null,
  p_event_ids           text[]  default null -- null = pilihan acara tidak diubah
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id    uuid;
  v_title text := nullif(trim(coalesce(p_title, '')), '');
  v_desc  text := trim(coalesce(p_description, ''));
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  if v_title is null or p_price is null or p_price < 1000 then
    raise exception 'INVALID_PACKAGE_DATA'
      using detail = 'Nama bundel wajib diisi dan harga minimal Rp1.000.';
  end if;

  if p_bundle_id is null then
    insert into public.bundles (title, description, price, is_active, grants_new_packages)
    values (v_title, v_desc, p_price, coalesce(p_is_active, true), coalesce(p_grants_new_packages, false))
    returning id into v_id;
  else
    update public.bundles
    set title               = v_title,
        description         = v_desc,
        price               = p_price,
        is_active           = coalesce(p_is_active, is_active),
        grants_new_packages = coalesce(p_grants_new_packages, grants_new_packages),
        updated_at          = now()
    where id = p_bundle_id
    returning id into v_id;

    if v_id is null then
      raise exception 'PACKAGE_NOT_FOUND';
    end if;
  end if;

  delete from public.bundle_packages
  where bundle_id = v_id and package_id <> all (coalesce(p_package_ids, '{}'));

  insert into public.bundle_packages (bundle_id, package_id)
  select v_id, p.id from public.packages p where p.id = any (coalesce(p_package_ids, '{}'))
  on conflict do nothing;

  insert into public.package_access (user_id, package_id, granted_by, granted_at, expires_at)
  select distinct o.user_id, bp.package_id, null::uuid, now(), null::timestamptz
  from public.orders o
  join public.bundle_packages bp on bp.bundle_id = o.bundle_id
  where o.bundle_id = v_id and o.status = 'paid'
    and (select grants_new_packages from public.bundles where id = v_id)
  on conflict (user_id, package_id) do update set expires_at = null;

  if p_event_ids is not null then
    delete from public.bundle_events where bundle_id = v_id and event_id <> all (p_event_ids);
    insert into public.bundle_events (bundle_id, event_id)
    select v_id, e.id from public.events e where e.id = any (p_event_ids)
    on conflict do nothing;
  end if;

  return v_id;
end;
$$;

revoke execute on function public.admin_save_bundle(uuid, text, text, integer, uuid[], boolean, boolean, text[]) from public, anon;
grant execute on function public.admin_save_bundle(uuid, text, text, integer, uuid[], boolean, boolean, text[]) to authenticated;
