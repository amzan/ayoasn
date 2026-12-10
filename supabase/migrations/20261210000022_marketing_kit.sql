-- =============================================================================
-- AyoASN — Tautan marketing kit affiliate, diatur admin. Kosong = tombol disembunyikan.
-- =============================================================================
alter table public.app_settings
  add column marketing_kit_url text
  default 'https://drive.google.com/drive/folders/1jbWwZICC_nLglYjEjmUrC_sQZZyjOTti?usp=sharing'
  check (marketing_kit_url ~ '^https://' and length(marketing_kit_url) <= 2000);

create or replace function public.admin_save_marketing_kit(p_url text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  update public.app_settings set marketing_kit_url = nullif(trim(coalesce(p_url, '')), '') where id;
end;
$$;
revoke execute on function public.admin_save_marketing_kit(text) from public, anon;
grant execute on function public.admin_save_marketing_kit(text) to authenticated;
