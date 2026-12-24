-- =============================================================================
-- AyoASN — Hapus fitur Pet Yoko beserta kolom pengaturannya.
-- =============================================================================

drop function if exists public.admin_save_pet_settings(boolean, jsonb);

alter table public.app_settings
  drop column if exists pet_enabled,
  drop column if exists pet_dialogs;
