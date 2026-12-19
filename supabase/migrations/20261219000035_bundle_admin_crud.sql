-- =============================================================================
-- AyoASN — Pengelolaan bundel di panel admin: edit nama, deskripsi, harga,
-- isi paket, status aktif, serta tambah bundel baru.
-- =============================================================================

alter table public.bundles
  add column if not exists description text not null default '';

drop function if exists public.admin_save_bundle(uuid, integer, uuid[]);

create or replace function public.admin_save_bundle(
  p_bundle_id           uuid,
  p_title               text,
  p_description         text,
  p_price               integer,
  p_package_ids         uuid[],
  p_is_active           boolean default true,
  p_grants_new_packages boolean default null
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

  return v_id;
end;
$$;

revoke execute on function public.admin_save_bundle(uuid, text, text, integer, uuid[], boolean, boolean) from public, anon;
grant execute on function public.admin_save_bundle(uuid, text, text, integer, uuid[], boolean, boolean) to authenticated;
