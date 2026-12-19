-- =============================================================================
-- AyoASN — Tautan media sosial di footer (diatur ulang lewat dashboard admin).
-- Kosong (null) = ikon tidak ditampilkan di footer.
-- =============================================================================

alter table public.app_settings
  add column if not exists social_whatsapp  text check (social_whatsapp ~ '^https://'),
  add column if not exists social_instagram text check (social_instagram ~ '^https://'),
  add column if not exists social_facebook  text check (social_facebook ~ '^https://'),
  add column if not exists social_threads   text check (social_threads ~ '^https://');

update public.app_settings
set
  social_whatsapp  = coalesce(social_whatsapp,  'https://whatsapp.com/channel/0029VbEF2mKLdQeUmUfR5A1C'),
  social_instagram = coalesce(social_instagram, 'https://www.instagram.com/ayoasn.id'),
  social_facebook  = coalesce(social_facebook,  'https://www.facebook.com/profile.php?id=61576131020071'),
  social_threads   = coalesce(social_threads,   'https://www.threads.com/@ayoasn.id')
where id;

create or replace function public.admin_save_social_links(
  p_whatsapp  text,
  p_instagram text,
  p_facebook  text,
  p_threads   text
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
  update public.app_settings set
    social_whatsapp  = nullif(trim(coalesce(p_whatsapp, '')), ''),
    social_instagram = nullif(trim(coalesce(p_instagram, '')), ''),
    social_facebook  = nullif(trim(coalesce(p_facebook, '')), ''),
    social_threads   = nullif(trim(coalesce(p_threads, '')), '')
  where id;
end;
$$;

revoke execute on function public.admin_save_social_links(text, text, text, text) from public, anon;
grant execute on function public.admin_save_social_links(text, text, text, text) to authenticated;
