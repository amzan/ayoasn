-- =============================================================================
-- AyoASN — Pengelolaan acara (Tryout Akbar) dari panel admin (/admin/toakbar).
-- * packages.is_event: paket acara (slug = events.package_slug), diisi otomatis oleh trigger.
--   Paket acara tidak tampil di katalog/halaman publik tryout; hanya dikerjakan lewat halaman acara.
-- * admin_save_event: atur jadwal, kuota, dan diskon acara.
-- * admin_create_event_package: buat paket SKD (TWK 30, TIU 35, TKP 45; 100 menit) dari bank soal,
--   isi otomatis (admin_autofill_package), dan terbitkan bila soalnya lengkap.
-- =============================================================================

alter table public.packages add column is_event boolean not null default false;

create or replace function public._packages_set_is_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.is_event := exists (select 1 from public.events where package_slug = new.slug);
  return new;
end;
$$;
create trigger packages_is_event before insert or update of slug on public.packages
  for each row execute function public._packages_set_is_event();

update public.packages p set is_event = true
where exists (select 1 from public.events e where e.package_slug = p.slug);

-- ---------- Konfigurasi acara ----------
create or replace function public.admin_save_event(
  p_id               text,
  p_starts_at        timestamptz,
  p_ends_at          timestamptz,
  p_quota            int,
  p_discount_percent int,
  p_discount_until   timestamptz
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_registered int;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  if not exists (select 1 from public.events where id = p_id) then
    raise exception 'EVENT_NOT_FOUND';
  end if;
  if p_starts_at is null or p_ends_at is null or p_ends_at <= p_starts_at then
    raise exception 'INVALID_EVENT_DATA' using detail = 'Jam tutup harus setelah jam buka.';
  end if;
  select count(*) into v_registered from public.event_registrations where event_id = p_id;
  if p_quota is null or p_quota < 1 or p_quota < v_registered then
    raise exception 'INVALID_EVENT_DATA'
      using detail = format('Kuota minimal 1 dan tidak boleh kurang dari peserta yang sudah terdaftar (%s).', v_registered);
  end if;
  if p_discount_percent is null or p_discount_percent not between 0 and 90 then
    raise exception 'INVALID_EVENT_DATA' using detail = 'Diskon harus 0–90%.';
  end if;
  if p_discount_percent > 0 and (p_discount_until is null or p_discount_until <= p_ends_at) then
    raise exception 'INVALID_EVENT_DATA' using detail = 'Batas berlaku diskon harus setelah acara ditutup.';
  end if;

  update public.events set
    starts_at        = p_starts_at,
    ends_at          = p_ends_at,
    quota            = p_quota,
    discount_percent = p_discount_percent,
    discount_until   = case when p_discount_percent > 0 then p_discount_until end
  where id = p_id;
end;
$$;
revoke execute on function public.admin_save_event(text, timestamptz, timestamptz, int, int, timestamptz) from public, anon;
grant execute on function public.admin_save_event(text, timestamptz, timestamptz, int, int, timestamptz) to authenticated;

-- ---------- Paket acara dari bank soal ----------
-- Idempoten: bila paket acara sudah ada, kembalikan paket itu tanpa mengubahnya.
create or replace function public.admin_create_event_package(p_event_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event  public.events;
  v_cat    uuid;
  v_id     uuid;
  v_filled int;
  v_ready  boolean;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  select * into v_event from public.events where id = p_event_id;
  if not found then
    raise exception 'EVENT_NOT_FOUND';
  end if;

  select id into v_id from public.packages where slug = v_event.package_slug;
  if v_id is not null then
    return jsonb_build_object('id', v_id, 'created', false, 'added', 0,
                              'published', (select is_published from public.packages where id = v_id));
  end if;

  select id into v_cat from public.categories order by (slug = 'cpns') desc, sort_order, name limit 1;
  if v_cat is null then
    raise exception 'INVALID_PACKAGE_DATA' using detail = 'Buat minimal satu kategori dulu.';
  end if;

  v_id := public.admin_save_package(null, jsonb_build_object(
    'category_id', v_cat,
    'slug', v_event.package_slug,
    'title', v_event.title,
    'description', 'Tryout Akbar SKD se-Indonesia: 110 soal TWK, TIU, dan TKP dalam 100 menit, dengan peringkat langsung.',
    'difficulty', 'sedang',
    'duration_minutes', 100,
    'is_premium', false,
    'shuffle_questions', true,
    'shuffle_options', true,
    'is_published', false,
    'sections', jsonb_build_array(
      jsonb_build_object('subtest', 'TWK', 'question_count', 30, 'passing_grade', 65, 'correct_points', 5),
      jsonb_build_object('subtest', 'TIU', 'question_count', 35, 'passing_grade', 80, 'correct_points', 5),
      jsonb_build_object('subtest', 'TKP', 'question_count', 45, 'passing_grade', 166)
    )
  ));
  v_filled := public.admin_autofill_package(v_id);

  select bool_and((x ->> 'assigned')::int >= (x ->> 'question_count')::int) into v_ready
  from jsonb_array_elements(public._package_section_status(v_id)) x;
  if coalesce(v_ready, false) then
    update public.packages set is_published = true where id = v_id;
  end if;

  return jsonb_build_object('id', v_id, 'created', true, 'added', v_filled, 'published', coalesce(v_ready, false));
end;
$$;
revoke execute on function public.admin_create_event_package(text) from public, anon;
grant execute on function public.admin_create_event_package(text) to authenticated;
