-- =============================================================================
-- AyoASN — Pengaturan SEO oleh admin: kode verifikasi webmaster (Google Search Console,
-- Bing, Yandex), ID Google Analytics 4 / Tag Manager, dan judul & deskripsi default situs.
-- Semua nilai ini memang tampil publik di <head>, jadi aman dibaca anon lewat app_settings.
-- Kosong (null) = tidak dipasang / pakai default di kode.
-- =============================================================================
alter table public.app_settings
  add column seo_google_verification text check (seo_google_verification ~ '^[A-Za-z0-9_+=/.-]{1,200}$'),
  add column seo_bing_verification   text check (seo_bing_verification ~ '^[A-Za-z0-9_+=/.-]{1,200}$'),
  add column seo_yandex_verification text check (seo_yandex_verification ~ '^[A-Za-z0-9_+=/.-]{1,200}$'),
  add column seo_ga_id               text check (seo_ga_id ~ '^G-[A-Z0-9]{4,20}$'),
  add column seo_gtm_id              text check (seo_gtm_id ~ '^GTM-[A-Z0-9]{4,12}$'),
  add column seo_title               text check (length(seo_title) between 1 and 120),
  add column seo_description         text check (length(seo_description) between 1 and 300);

create or replace function public.admin_save_seo_settings(
  p_google_verification text,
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
    seo_bing_verification   = nullif(trim(coalesce(p_bing_verification, '')), ''),
    seo_yandex_verification = nullif(trim(coalesce(p_yandex_verification, '')), ''),
    seo_ga_id               = nullif(upper(trim(coalesce(p_ga_id, ''))), ''),
    seo_gtm_id              = nullif(upper(trim(coalesce(p_gtm_id, ''))), ''),
    seo_title               = nullif(trim(coalesce(p_title, '')), ''),
    seo_description         = nullif(trim(coalesce(p_description, '')), '')
  where id;
end;
$$;
revoke execute on function public.admin_save_seo_settings(text, text, text, text, text, text, text) from public, anon;
grant execute on function public.admin_save_seo_settings(text, text, text, text, text, text, text) to authenticated;
