-- =============================================================================
-- AyoASN — Tryout Akbar sebagai serial batch (Batch #1, Batch #2, dst.).
-- * Acara yang sudah ada (toakbar-2026) otomatis menjadi Batch #1 beserta seluruh
--   record peserta (event_registrations) dan pengerjaan soal (attempts).
-- * admin_create_next_toakbar_batch: membuat Batch #N berikutnya dengan template
--   yang sama (kuota, diskon, durasi) siap diisi paket soal dari Bank Soal.
-- =============================================================================

alter table public.events
  add column if not exists series text not null default 'toakbar',
  add column if not exists batch_number int not null default 1 check (batch_number >= 1);

create unique index if not exists events_series_batch_idx
  on public.events (series, batch_number);

-- Buat batch Tryout Akbar berikutnya (Batch #2, #3, dst.).
create or replace function public.admin_create_next_toakbar_batch()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_last           public.events;
  v_next           int;
  v_id             text;
  v_slug           text;
  v_title          text;
  v_starts_at      timestamptz;
  v_ends_at        timestamptz;
  v_quota          int;
  v_discount       int;
  v_discount_until timestamptz;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;

  select * into v_last
  from public.events
  where series = 'toakbar'
  order by batch_number desc
  limit 1;

  v_next := coalesce(v_last.batch_number, 0) + 1;
  v_id := 'toakbar-batch-' || v_next;
  v_slug := 'tryout-akbar-batch-' || v_next;
  v_title := 'Tryout Akbar Batch #' || v_next;

  -- Jadwal bawaan: 7 hari ke depan pukul 15.00–20.00 WIB (bisa langsung diubah admin).
  v_starts_at := ((date_trunc('day', now() at time zone 'Asia/Jakarta') + interval '7 days' + interval '15 hours')
    at time zone 'Asia/Jakarta');
  v_ends_at := v_starts_at + interval '5 hours';
  v_quota := coalesce(v_last.quota, 500);
  v_discount := coalesce(v_last.discount_percent, 10);
  v_discount_until := case when v_discount > 0 then v_ends_at + interval '7 days' else null end;

  insert into public.events (
    id, title, package_slug, starts_at, ends_at, quota, discount_percent, discount_until, series, batch_number
  ) values (
    v_id, v_title, v_slug, v_starts_at, v_ends_at, v_quota, v_discount, v_discount_until, 'toakbar', v_next
  );

  return jsonb_build_object(
    'id', v_id,
    'batch_number', v_next,
    'title', v_title,
    'package_slug', v_slug
  );
end;
$$;

revoke execute on function public.admin_create_next_toakbar_batch() from public, anon;
grant execute on function public.admin_create_next_toakbar_batch() to authenticated;
