-- =============================================================================
-- AyoASN — Hapus bundel dari panel admin (nonaktifkan bila sudah punya transaksi).
-- =============================================================================

create or replace function public.admin_delete_bundle(p_bundle_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  if not exists (select 1 from public.bundles where id = p_bundle_id) then
    raise exception 'PACKAGE_NOT_FOUND';
  end if;

  if exists (select 1 from public.orders where bundle_id = p_bundle_id) then
    update public.bundles
    set is_active = false, updated_at = now()
    where id = p_bundle_id;
    return 'archived';
  end if;

  delete from public.bundle_packages where bundle_id = p_bundle_id;
  delete from public.bundles where id = p_bundle_id;
  return 'deleted';
end;
$$;

revoke execute on function public.admin_delete_bundle(uuid) from public, anon;
grant execute on function public.admin_delete_bundle(uuid) to authenticated;
