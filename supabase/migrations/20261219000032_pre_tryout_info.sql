-- =============================================================================
-- AyoASN — Data persiapan sebelum tryout (nama lengkap, formasi, ekspektasi skor)
-- dan pembaruan papan peringkat agar menampilkan nama lengkap & formasi.
-- =============================================================================

alter table public.profiles
  add column if not exists formation text,
  add column if not exists expected_score int;

alter table public.attempts
  add column if not exists full_name text,
  add column if not exists formation text,
  add column if not exists expected_score int;

grant update (full_name, avatar_url, formation, expected_score) on public.profiles to authenticated;

-- Ganti start_attempt(uuid) dengan versi yang menerima data persiapan opsional
-- (default null agar kompatibel dengan pemanggilan lama & skrip uji).
drop function if exists public.start_attempt(uuid);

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

-- ---------------------------------------------------------------------------
-- Leaderboard: tampilkan nama lengkap dan formasi peserta.
-- ---------------------------------------------------------------------------
create or replace function public.get_leaderboard(p_package_id uuid, p_limit int default 50)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with best as (
    select distinct on (a.user_id)
      a.user_id, a.full_name as attempt_full_name, a.formation as attempt_formation,
      a.score_total, a.score_twk, a.score_tiu, a.score_tkp, a.passed, a.submitted_at
    from public.attempts a
    join public.packages p on p.id = a.package_id and (p.is_published or public.is_admin())
    where a.package_id = p_package_id and a.status <> 'in_progress'
    order by a.user_id, a.score_total desc, a.score_tkp desc, a.score_tiu desc, a.score_twk desc, a.submitted_at asc
  ),
  ranked as (
    select b.*,
      rank() over (order by b.score_total desc, b.score_tkp desc, b.score_tiu desc, b.score_twk desc) as rnk,
      row_number() over (order by b.score_total desc, b.score_tkp desc, b.score_tiu desc, b.score_twk desc, b.submitted_at asc) as rn
    from best b
  ),
  named as (
    select r.*,
      coalesce(nullif(trim(pr.full_name), ''), nullif(trim(r.attempt_full_name), ''), 'Peserta') as display_name,
      coalesce(nullif(trim(pr.formation), ''), nullif(trim(r.attempt_formation), '')) as formation,
      pr.avatar_url,
      (r.user_id = (select auth.uid())) as is_me
    from ranked r
    left join public.profiles pr on pr.id = r.user_id
  )
  select jsonb_build_object(
    'total_participants', (select count(*) from named),
    'entries', coalesce((
      select jsonb_agg(jsonb_build_object(
               'rank', n.rnk, 'name', n.display_name, 'formation', n.formation, 'avatar_url', n.avatar_url,
               'score_total', n.score_total, 'score_twk', n.score_twk,
               'score_tiu', n.score_tiu, 'score_tkp', n.score_tkp,
               'passed', n.passed, 'is_me', n.is_me
             ) order by n.rn)
      from named n
      where n.rn <= greatest(1, least(coalesce(p_limit, 50), 200))
    ), '[]'::jsonb),
    'me', (
      select jsonb_build_object(
               'rank', n.rnk, 'name', n.display_name, 'formation', n.formation, 'avatar_url', n.avatar_url,
               'score_total', n.score_total, 'score_twk', n.score_twk,
               'score_tiu', n.score_tiu, 'score_tkp', n.score_tkp,
               'passed', n.passed, 'is_me', true)
      from named n where n.is_me
    )
  );
$$;
