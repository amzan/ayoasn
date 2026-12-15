-- =============================================================================
-- AyoASN — Iklan pop up di halaman publik, dikelola admin di /admin/popup.
-- Jadwal (starts_at/ends_at, boleh kosong) diperiksa di browser (components/PromoPopup.tsx).
-- =============================================================================
create table public.popups (
  id         uuid primary key default gen_random_uuid(),
  title      text not null check (length(trim(title)) between 3 and 150),
  -- Path di situs ini atau URL http(s); skema lain (mis. javascript:) ditolak.
  image_url  text not null check (image_url ~ '^(/[^/\\]|https?://)'),
  link_url   text check (link_url ~ '^(/$|/[^/\\]|https?://)'),
  cta_label  text check (length(cta_label) <= 40),
  starts_at  timestamptz,
  ends_at    timestamptz,
  is_active  boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create trigger popups_updated_at before update on public.popups
  for each row execute function public.set_updated_at();

alter table public.popups enable row level security;
create policy "popups: baca yang aktif" on public.popups
  for select to anon, authenticated
  using (is_active or (select public.is_admin()));
create policy "popups: admin kelola" on public.popups
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
grant select on public.popups to anon;
grant select, insert, update, delete on public.popups to authenticated;
grant all on public.popups to service_role;

-- Iklan pertama: Tryout Akbar 2026, berhenti tayang saat acara ditutup.
insert into public.popups (title, image_url, link_url, cta_label, ends_at)
select 'Tryout Akbar Gratis, Sabtu 19 Desember 2026', '/images/popup/to-akbar-2026.jpg', '/toakbar',
       'Daftar sekarang', ends_at
from public.events where id = 'toakbar-2026';
