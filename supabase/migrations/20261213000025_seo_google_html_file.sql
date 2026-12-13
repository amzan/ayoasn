-- =============================================================================
-- AyoASN — Verifikasi Google Search Console lewat file HTML (googleXXXX.html).
-- Nama file disimpan di sini; aplikasi menyajikannya di /googleXXXX.html dengan isi
-- "google-site-verification: googleXXXX.html".
-- =============================================================================
alter table public.app_settings
  add column seo_google_html_file text check (seo_google_html_file ~ '^google[a-z0-9]{1,64}\.html$');

drop function public.admin_save_seo_settings(text, text, text, text, text, text, text);

create or replace function public.admin_save_seo_settings(
  p_google_verification text,
  p_google_html_file    text,
  p_bing_verification   text,
  p_yandex_verification text,
  p_ga_id               text,
  p_gtm_id              text,
  p_title               text,
  p_description         text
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
    seo_google_verification = nullif(trim(coalesce(p_google_verification, '')), ''),
    seo_google_html_file    = nullif(lower(trim(coalesce(p_google_html_file, ''))), ''),
    seo_bing_verification   = nullif(trim(coalesce(p_bing_verification, '')), ''),
    seo_yandex_verification = nullif(trim(coalesce(p_yandex_verification, '')), ''),
    seo_ga_id               = nullif(upper(trim(coalesce(p_ga_id, ''))), ''),
    seo_gtm_id              = nullif(upper(trim(coalesce(p_gtm_id, ''))), ''),
    seo_title               = nullif(trim(coalesce(p_title, '')), ''),
    seo_description         = nullif(trim(coalesce(p_description, '')), '')
  where id;
end;
$$;
revoke execute on function public.admin_save_seo_settings(text, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.admin_save_seo_settings(text, text, text, text, text, text, text, text) to authenticated;
