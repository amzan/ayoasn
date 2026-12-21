-- =============================================================================
-- AyoASN — Penghapusan massal soal (termasuk yang pernah dikerjakan) &
-- sistem Hold sementara semua paket tryout saat pembaruan soal.
-- =============================================================================

alter table public.app_settings
  add column if not exists tryout_hold boolean not null default false;

-- ---------- Admin: aktifkan / matikan mode Hold semua paket tryout ----------
create or replace function public.admin_set_tryout_hold(p_hold boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  update public.app_settings set tryout_hold = coalesce(p_hold, false) where id = true;
end;
$$;

revoke execute on function public.admin_set_tryout_hold(boolean) from public, anon;
grant execute on function public.admin_set_tryout_hold(boolean) to authenticated;

-- ---------- Admin: hapus sebagian soal sekaligus secara aman ----------
create or replace function public.admin_delete_questions(p_ids uuid[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids     uuid[];
  v_deleted int := 0;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;

  select coalesce(array_agg(distinct x), '{}') into v_ids
  from unnest(coalesce(p_ids, '{}')) as x
  where x is not null;

  if coalesce(array_length(v_ids, 1), 0) = 0 then
    return jsonb_build_object('deleted', 0);
  end if;

  -- Bersihkan referensi soal terhapus dari question_order & option_order di attempts.
  update public.attempts a
  set
    question_order = coalesce((
      select array_agg(qid order by ord)
      from unnest(a.question_order) with ordinality as t(qid, ord)
      where not (qid = any(v_ids))
    ), '{}'),
    option_order = a.option_order - array(select q::text from unnest(v_ids) as q)
  where a.question_order && v_ids;

  delete from public.package_questions where question_id = any(v_ids);
  delete from public.questions where id = any(v_ids);
  get diagnostics v_deleted = row_count;

  return jsonb_build_object('deleted', v_deleted);
end;
$$;

revoke execute on function public.admin_delete_questions(uuid[]) from public, anon;
grant execute on function public.admin_delete_questions(uuid[]) to authenticated;

-- Perbarui penghapusan satuan agar memakai aturan aman yang sama.
create or replace function public.admin_delete_question(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_res jsonb;
begin
  v_res := public.admin_delete_questions(array[p_id]);
  if coalesce((v_res ->> 'deleted')::int, 0) = 0 then
    raise exception 'QUESTION_NOT_FOUND';
  end if;
end;
$$;

-- ---------- start_attempt: tolak saat mode Hold aktif (kecuali admin) ----------
create or replace function public.start_attempt(
  p_package_id uuid,
  p_full_name text default null,
  p_formation text default null,
  p_expected_score int default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid         uuid := (select auth.uid());
  v_pkg         public.packages%rowtype;
  v_open        public.attempts%rowtype;
  s             record;
  v_ids         uuid[];
  v_order       uuid[] := '{}';
  v_opts        jsonb;
  v_id          uuid;
  v_event       public.events%rowtype;
  v_full_name   text := nullif(trim(p_full_name), '');
  v_formation   text := nullif(trim(p_formation), '');
  v_expected    int  := case when p_expected_score is not null and p_expected_score > 0 then p_expected_score else null end;
  v_prof        record;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  if not public.is_admin() and exists (
    select 1 from public.app_settings where id = true and tryout_hold = true
  ) then
    raise exception 'TRYOUT_ON_HOLD';
  end if;

  select * into v_pkg from public.packages where id = p_package_id;
  if not found or (not v_pkg.is_published and not public.is_admin()) then
    raise exception 'PACKAGE_NOT_FOUND';
  end if;
  if not public.can_access_package(p_package_id) then
    raise exception 'PREMIUM_REQUIRED';
  end if;

  -- Lanjutkan percobaan yang masih berjalan; tutup yang sudah lewat waktu.
  select * into v_open from public.attempts
  where user_id = v_uid and package_id = p_package_id and status = 'in_progress';
  if found then
    if now() <= v_open.deadline_at then
      return v_open.id;
    end if;
    perform public._finalize_attempt(v_open.id, 'expired');
  end if;

  -- Acara (Tryout Akbar): hanya peserta terdaftar, satu kali kesempatan, dimulai di jam acara.
  select * into v_event from public.events where package_slug = v_pkg.slug;
  if found and not public.is_admin() then
    if not exists (
      select 1 from public.event_registrations where event_id = v_event.id and user_id = v_uid
    ) then
      raise exception 'EVENT_NOT_REGISTERED';
    end if;
    if exists (
      select 1 from public.attempts where user_id = v_uid and package_id = p_package_id and status <> 'in_progress'
    ) then
      raise exception 'EVENT_ALREADY_DONE';
    end if;
    if now() < v_event.starts_at then
      raise exception 'EVENT_NOT_OPEN';
    end if;
    if now() >= v_event.ends_at then
      raise exception 'EVENT_CLOSED';
    end if;
  end if;

  -- Simpan data persiapan terbaru ke profil peserta agar terisi otomatis pada tryout berikutnya.
  if v_full_name is not null or v_formation is not null or v_expected is not null then
    update public.profiles
    set full_name      = coalesce(v_full_name, full_name),
        formation      = coalesce(v_formation, formation),
        expected_score = coalesce(v_expected, expected_score)
    where id = v_uid;
  end if;

  select full_name, formation, expected_score into v_prof
  from public.profiles where id = v_uid;

  v_full_name := coalesce(v_full_name, nullif(trim(v_prof.full_name), ''));
  v_formation := coalesce(v_formation, nullif(trim(v_prof.formation), ''));
  v_expected  := coalesce(v_expected, v_prof.expected_score);

  -- Susun soal per subtes sesuai urutan & jumlah di package_sections.
  for s in
    select * from public.package_sections
    where package_id = p_package_id
    order by sort_order
  loop
    select array_agg(x.id order by x.rn) into v_ids
    from (
      select q.id,
             row_number() over (
               order by (case when v_pkg.shuffle_questions then random() end), pq.position, q.created_at, q.id
             ) as rn
      from public.package_questions pq
      join public.questions q on q.id = pq.question_id
      where pq.package_id = p_package_id
        and q.subtest = s.subtest
        and q.is_active
    ) x
    where x.rn <= s.question_count;

    if coalesce(array_length(v_ids, 1), 0) < s.question_count then
      raise exception 'PACKAGE_INCOMPLETE'
        using detail = format('Subtes %s membutuhkan %s soal aktif, tersedia %s.',
                              s.subtest, s.question_count, coalesce(array_length(v_ids, 1), 0));
    end if;
    v_order := v_order || v_ids;
  end loop;

  if coalesce(array_length(v_order, 1), 0) = 0 then
    raise exception 'PACKAGE_INCOMPLETE' using detail = 'Paket belum memiliki subtes.';
  end if;

  select jsonb_object_agg(
           t.qid::text,
           coalesce((
             select jsonb_agg(o.id order by (case when v_pkg.shuffle_options then random() end), o.label)
             from public.question_options o
             where o.question_id = t.qid
           ), '[]'::jsonb)
         )
  into v_opts
  from unnest(v_order) as t(qid);

  insert into public.attempts (
    user_id, package_id, deadline_at, question_order, option_order,
    full_name, formation, expected_score
  )
  values (
    v_uid, p_package_id, now() + make_interval(mins => v_pkg.duration_minutes), v_order, v_opts,
    v_full_name, v_formation, v_expected
  )
  on conflict (user_id, package_id) where status = 'in_progress' do nothing
  returning id into v_id;

  if v_id is null then
    select id into v_id from public.attempts
    where user_id = v_uid and package_id = p_package_id and status = 'in_progress';
  end if;

  return v_id;
end;
$$;

revoke execute on function public.start_attempt(uuid, text, text, int) from public, anon;
grant execute on function public.start_attempt(uuid, text, text, int) to authenticated;
