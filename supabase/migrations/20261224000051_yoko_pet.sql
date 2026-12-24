-- =============================================================================
-- AyoASN — Pengaturan Pet Animasi "Yoko" di beranda (tampil/sembunyi & dialog).
-- =============================================================================

alter table public.app_settings
  add column if not exists pet_enabled boolean not null default true,
  add column if not exists pet_dialogs jsonb not null default '["Salam pejuang CPNS, perkenalkan aku Yoko", "Sudah siap dengan CPNS 2027?"]'::jsonb;

create or replace function public.admin_save_pet_settings(
  p_enabled boolean,
  p_dialogs jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_clean jsonb;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  if jsonb_typeof(p_dialogs) is distinct from 'array' then
    raise exception 'INVALID_PET_DATA';
  end if;

  select coalesce(jsonb_agg(trim(val)), '[]'::jsonb)
  into v_clean
  from jsonb_array_elements_text(p_dialogs) as val
  where length(trim(val)) > 0 and length(trim(val)) <= 160;

  if jsonb_array_length(v_clean) = 0 then
    v_clean := '["Salam pejuang CPNS, perkenalkan aku Yoko", "Sudah siap dengan CPNS 2027?"]'::jsonb;
  end if;

  update public.app_settings set
    pet_enabled = coalesce(p_enabled, true),
    pet_dialogs = v_clean
  where id = true;
end;
$$;

revoke execute on function public.admin_save_pet_settings(boolean, jsonb) from public, anon;
grant execute on function public.admin_save_pet_settings(boolean, jsonb) to authenticated;
