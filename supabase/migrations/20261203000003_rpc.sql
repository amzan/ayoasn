-- =============================================================================
-- AyoASN — RPC (security definer)
-- Semua logika ujian & penilaian berjalan di server. Kunci jawaban dan bobot TKP
-- hanya keluar lewat get_attempt_review, dan hanya setelah percobaan selesai.
--
-- Kode error (dipetakan ke pesan Indonesia di aplikasi):
--   NOT_AUTHENTICATED, FORBIDDEN, PACKAGE_NOT_FOUND, PREMIUM_REQUIRED,
--   PACKAGE_INCOMPLETE, ATTEMPT_NOT_FOUND, ATTEMPT_IN_PROGRESS,
--   INVALID_QUESTION, INVALID_OPTION
-- Kondisi yang mengubah data (waktu habis) dikembalikan sebagai jsonb, bukan
-- exception, agar finalisasi tidak ikut di-rollback.
-- =============================================================================

-- Toleransi latensi jaringan untuk jawaban yang terkirim tepat di detik terakhir.
create or replace function public._grace_period()
returns interval
language sql
immutable
as $$ select interval '5 seconds' $$;

-- ---------------------------------------------------------------------------
-- Akses paket
-- ---------------------------------------------------------------------------
create or replace function public.can_access_package(p_package_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.packages p
    where p.id = p_package_id
      and (
        public.is_admin()
        or (
          p.is_published
          and (select auth.uid()) is not null
          and (
            not p.is_premium
            or exists (
              select 1 from public.package_access pa
              where pa.package_id = p.id
                and pa.user_id = (select auth.uid())
                and (pa.expires_at is null or pa.expires_at > now())
            )
          )
        )
      )
  );
$$;

-- ---------------------------------------------------------------------------
-- Finalisasi & penilaian (internal, tidak bisa dipanggil klien)
-- ---------------------------------------------------------------------------
create or replace function public._finalize_attempt(p_attempt_id uuid, p_status public.attempt_status)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  a              public.attempts%rowtype;
  s              record;
  v_total        int;
  v_answered     int;
  v_correct      int;
  v_weight       int;
  v_score        int;
  v_max          int;
  v_passed_sec   boolean;
  v_sections     jsonb := '[]'::jsonb;
  v_twk          int := 0;
  v_tiu          int := 0;
  v_tkp          int := 0;
  v_sum          int := 0;
  v_correct_all  int := 0;
  v_wrong_all    int := 0;
  v_blank_all    int := 0;
  v_passed       boolean := true;
  v_pass_total   int;
begin
  if p_status = 'in_progress' then
    raise exception 'invalid final status';
  end if;

  select * into a from public.attempts where id = p_attempt_id for update;
  if not found or a.status <> 'in_progress' then
    return; -- sudah final: idempoten
  end if;

  for s in
    select ps.* from public.package_sections ps
    where ps.package_id = a.package_id
    order by ps.sort_order
  loop
    select
      count(*)::int,
      count(ans.option_id)::int,
      (count(*) filter (where o.is_correct))::int,
      coalesce(sum(o.weight), 0)::int
    into v_total, v_answered, v_correct, v_weight
    from unnest(a.question_order) as t(qid)
    join public.questions q on q.id = t.qid and q.subtest = s.subtest
    left join public.attempt_answers ans on ans.attempt_id = a.id and ans.question_id = t.qid
    left join public.question_options o on o.id = ans.option_id and o.question_id = t.qid;

    if s.subtest = 'TKP' then
      v_score := v_weight;
      v_max := v_total * 5;
    else
      v_score := v_correct * s.correct_points;
      v_max := v_total * s.correct_points;
      v_correct_all := v_correct_all + v_correct;
      v_wrong_all := v_wrong_all + (v_answered - v_correct);
    end if;

    v_passed_sec := v_score >= s.passing_grade;
    v_passed := v_passed and v_passed_sec;
    v_blank_all := v_blank_all + (v_total - v_answered);
    v_sum := v_sum + v_score;

    case s.subtest
      when 'TWK' then v_twk := v_score;
      when 'TIU' then v_tiu := v_score;
      when 'TKP' then v_tkp := v_score;
    end case;

    v_sections := v_sections || jsonb_build_array(jsonb_build_object(
      'subtest', s.subtest,
      'score', v_score,
      'max_score', v_max,
      'passing_grade', s.passing_grade,
      'passed', v_passed_sec,
      'total', v_total,
      'answered', v_answered,
      'blank', v_total - v_answered,
      'correct', case when s.subtest = 'TKP' then null else v_correct end,
      'wrong', case when s.subtest = 'TKP' then null else v_answered - v_correct end
    ));
  end loop;

  select passing_total into v_pass_total from public.packages where id = a.package_id;
  if v_pass_total is not null and v_sum < v_pass_total then
    v_passed := false;
  end if;

  update public.attempts set
    status          = p_status,
    submitted_at    = least(now(), deadline_at),
    score_twk       = v_twk,
    score_tiu       = v_tiu,
    score_tkp       = v_tkp,
    score_total     = v_sum,
    correct_count   = v_correct_all,
    wrong_count     = v_wrong_all,
    blank_count     = v_blank_all,
    passed          = v_passed,
    section_results = v_sections
  where id = a.id;
end;
$$;

-- Dijalankan pg_cron tiap menit (cadangan bila peserta menutup tab saat waktu habis).
create or replace function public.finalize_expired_attempts()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  n int := 0;
begin
  for r in
    select id from public.attempts
    where status = 'in_progress' and deadline_at + public._grace_period() < now()
    for update skip locked
  loop
    perform public._finalize_attempt(r.id, 'expired');
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- ---------------------------------------------------------------------------
-- Mulai / lanjutkan ujian
-- ---------------------------------------------------------------------------
create or replace function public.start_attempt(p_package_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid      uuid := auth.uid();
  v_pkg      public.packages%rowtype;
  v_open     public.attempts%rowtype;
  s          record;
  v_ids      uuid[];
  v_order    uuid[] := '{}';
  v_opts     jsonb;
  v_id       uuid;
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

  insert into public.attempts (user_id, package_id, deadline_at, question_order, option_order)
  values (v_uid, p_package_id, now() + make_interval(mins => v_pkg.duration_minutes), v_order, v_opts)
  on conflict (user_id, package_id) where status = 'in_progress' do nothing
  returning id into v_id;

  if v_id is null then
    -- Permintaan paralel (double-klik) sudah membuat percobaan lebih dulu.
    select id into v_id from public.attempts
    where user_id = v_uid and package_id = p_package_id and status = 'in_progress';
  end if;

  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Ambil soal untuk halaman ujian (TANPA kunci / bobot)
-- ---------------------------------------------------------------------------
create or replace function public.get_attempt_questions(p_attempt_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  a          public.attempts%rowtype;
  v_pkg      public.packages%rowtype;
  v_sections jsonb;
  v_items    jsonb;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  select * into a from public.attempts where id = p_attempt_id and user_id = auth.uid();
  if not found then
    raise exception 'ATTEMPT_NOT_FOUND';
  end if;

  if a.status = 'in_progress' and now() > a.deadline_at + public._grace_period() then
    perform public._finalize_attempt(a.id, 'expired');
    a.status := 'expired';
  end if;

  select * into v_pkg from public.packages where id = a.package_id;

  if a.status <> 'in_progress' then
    return jsonb_build_object(
      'attempt', jsonb_build_object(
        'id', a.id, 'status', a.status,
        'package', jsonb_build_object('id', v_pkg.id, 'slug', v_pkg.slug, 'title', v_pkg.title)
      ),
      'sections', '[]'::jsonb,
      'questions', '[]'::jsonb
    );
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'subtest', x.subtest, 'count', x.cnt, 'start', x.first_no
         ) order by x.first_no), '[]'::jsonb)
  into v_sections
  from (
    select q.subtest, count(*)::int as cnt, min(t.ord)::int as first_no
    from unnest(a.question_order) with ordinality as t(qid, ord)
    join public.questions q on q.id = t.qid
    group by q.subtest
  ) x;

  select coalesce(jsonb_agg(jsonb_build_object(
           'no', t.ord,
           'id', q.id,
           'subtest', q.subtest,
           'body', q.body,
           'image_url', q.image_url,
           'options', coalesce((
             select jsonb_agg(jsonb_build_object(
                      'id', o.id,
                      'label', chr(64 + e.ord::int),
                      'body', o.body,
                      'image_url', o.image_url
                    ) order by e.ord)
             from jsonb_array_elements_text(a.option_order -> (q.id::text)) with ordinality as e(oid, ord)
             join public.question_options o on o.id = e.oid::uuid
           ), '[]'::jsonb),
           'answer', ans.option_id,
           'doubtful', coalesce(ans.is_doubtful, false)
         ) order by t.ord), '[]'::jsonb)
  into v_items
  from unnest(a.question_order) with ordinality as t(qid, ord)
  join public.questions q on q.id = t.qid
  left join public.attempt_answers ans on ans.attempt_id = a.id and ans.question_id = q.id;

  return jsonb_build_object(
    'attempt', jsonb_build_object(
      'id', a.id,
      'status', a.status,
      'started_at', a.started_at,
      'deadline_at', a.deadline_at,
      'server_now', now(),
      'duration_minutes', v_pkg.duration_minutes,
      'package', jsonb_build_object('id', v_pkg.id, 'slug', v_pkg.slug, 'title', v_pkg.title)
    ),
    'sections', v_sections,
    'questions', v_items
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Simpan jawaban (dipanggil setiap peserta memilih opsi / menandai ragu-ragu)
-- p_option_id null = kosongkan jawaban.
-- ---------------------------------------------------------------------------
create or replace function public.save_answer(
  p_attempt_id  uuid,
  p_question_id uuid,
  p_option_id   uuid,
  p_is_doubtful boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.attempts%rowtype;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  select * into a from public.attempts
  where id = p_attempt_id and user_id = auth.uid()
  for update;
  if not found then
    raise exception 'ATTEMPT_NOT_FOUND';
  end if;

  if a.status <> 'in_progress' then
    return jsonb_build_object('ok', false, 'reason', 'ATTEMPT_CLOSED', 'status', a.status, 'server_now', now());
  end if;

  if now() > a.deadline_at + public._grace_period() then
    perform public._finalize_attempt(a.id, 'expired');
    return jsonb_build_object('ok', false, 'reason', 'TIME_UP', 'status', 'expired', 'server_now', now());
  end if;

  if not (p_question_id = any (a.question_order)) then
    raise exception 'INVALID_QUESTION';
  end if;

  if p_option_id is not null and not ((a.option_order -> (p_question_id::text)) ? (p_option_id::text)) then
    raise exception 'INVALID_OPTION';
  end if;

  insert into public.attempt_answers (attempt_id, question_id, option_id, is_doubtful, updated_at)
  values (a.id, p_question_id, p_option_id, coalesce(p_is_doubtful, false), now())
  on conflict (attempt_id, question_id) do update
    set option_id = excluded.option_id,
        is_doubtful = excluded.is_doubtful,
        updated_at = excluded.updated_at;

  return jsonb_build_object('ok', true, 'server_now', now(), 'deadline_at', a.deadline_at);
end;
$$;

-- ---------------------------------------------------------------------------
-- Hasil
-- ---------------------------------------------------------------------------
create or replace function public.get_attempt_result(p_attempt_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  a     public.attempts%rowtype;
  v_pkg public.packages%rowtype;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  select * into a from public.attempts
  where id = p_attempt_id and (user_id = auth.uid() or public.is_admin());
  if not found then
    raise exception 'ATTEMPT_NOT_FOUND';
  end if;

  if a.status = 'in_progress' then
    if now() > a.deadline_at + public._grace_period() then
      perform public._finalize_attempt(a.id, 'expired');
      select * into a from public.attempts where id = p_attempt_id;
    else
      raise exception 'ATTEMPT_IN_PROGRESS';
    end if;
  end if;

  select * into v_pkg from public.packages where id = a.package_id;

  return jsonb_build_object(
    'id', a.id,
    'status', a.status,
    'package', jsonb_build_object('id', v_pkg.id, 'slug', v_pkg.slug, 'title', v_pkg.title),
    'started_at', a.started_at,
    'submitted_at', a.submitted_at,
    'duration_seconds', floor(extract(epoch from (a.submitted_at - a.started_at)))::int,
    'score_twk', a.score_twk,
    'score_tiu', a.score_tiu,
    'score_tkp', a.score_tkp,
    'score_total', a.score_total,
    'correct_count', a.correct_count,
    'wrong_count', a.wrong_count,
    'blank_count', a.blank_count,
    'passed', a.passed,
    'passing_total', v_pkg.passing_total,
    'sections', a.section_results
  );
end;
$$;

-- Selesaikan ujian (tombol "Selesai" atau auto-submit saat waktu habis).
create or replace function public.submit_attempt(p_attempt_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.attempts%rowtype;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  select * into a from public.attempts where id = p_attempt_id and user_id = auth.uid();
  if not found then
    raise exception 'ATTEMPT_NOT_FOUND';
  end if;

  if a.status = 'in_progress' then
    perform public._finalize_attempt(
      a.id,
      case when now() > a.deadline_at + public._grace_period()
           then 'expired'::public.attempt_status
           else 'submitted'::public.attempt_status end
    );
  end if;

  return public.get_attempt_result(p_attempt_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- Pembahasan: kunci, bobot TKP & penjelasan — hanya setelah ujian selesai.
-- ---------------------------------------------------------------------------
create or replace function public.get_attempt_review(p_attempt_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.attempts%rowtype;
  v_items jsonb;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  select * into a from public.attempts
  where id = p_attempt_id and (user_id = auth.uid() or public.is_admin());
  if not found then
    raise exception 'ATTEMPT_NOT_FOUND';
  end if;
  if a.status = 'in_progress' then
    raise exception 'ATTEMPT_IN_PROGRESS';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'no', t.ord,
           'id', q.id,
           'subtest', q.subtest,
           'topic', tp.name,
           'body', q.body,
           'image_url', q.image_url,
           'explanation', q.explanation,
           'answer', ans.option_id,
           'doubtful', coalesce(ans.is_doubtful, false),
           'is_correct', case when q.subtest = 'TKP' then null else coalesce(chosen.is_correct, false) end,
           'points', case
                       when q.subtest = 'TKP' then coalesce(chosen.weight, 0)
                       when chosen.is_correct then coalesce(ps.correct_points, 5)
                       else 0
                     end,
           'options', coalesce((
             select jsonb_agg(jsonb_build_object(
                      'id', o.id,
                      'label', chr(64 + e.ord::int),
                      'body', o.body,
                      'image_url', o.image_url,
                      'is_correct', o.is_correct,
                      'weight', o.weight
                    ) order by e.ord)
             from jsonb_array_elements_text(a.option_order -> (q.id::text)) with ordinality as e(oid, ord)
             join public.question_options o on o.id = e.oid::uuid
           ), '[]'::jsonb)
         ) order by t.ord), '[]'::jsonb)
  into v_items
  from unnest(a.question_order) with ordinality as t(qid, ord)
  join public.questions q on q.id = t.qid
  left join public.topics tp on tp.id = q.topic_id
  left join public.package_sections ps on ps.package_id = a.package_id and ps.subtest = q.subtest
  left join public.attempt_answers ans on ans.attempt_id = a.id and ans.question_id = q.id
  left join public.question_options chosen on chosen.id = ans.option_id and chosen.question_id = q.id;

  return jsonb_build_object('attempt_id', a.id, 'questions', v_items);
end;
$$;

-- ---------------------------------------------------------------------------
-- Leaderboard: skor terbaik tiap peserta pada satu paket.
-- Nama disamarkan (nama depan + inisial) untuk menjaga privasi.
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
      a.user_id, a.score_total, a.score_twk, a.score_tiu, a.score_tkp, a.passed, a.submitted_at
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
      case
        when coalesce(trim(pr.full_name), '') = '' then 'Peserta'
        when position(' ' in trim(pr.full_name)) = 0 then trim(pr.full_name)
        else split_part(trim(pr.full_name), ' ', 1) || ' ' ||
             upper(left(split_part(trim(pr.full_name), ' ', 2), 1)) || '.'
      end as display_name,
      pr.avatar_url,
      (r.user_id = (select auth.uid())) as is_me
    from ranked r
    left join public.profiles pr on pr.id = r.user_id
  )
  select jsonb_build_object(
    'total_participants', (select count(*) from named),
    'entries', coalesce((
      select jsonb_agg(jsonb_build_object(
               'rank', n.rnk, 'name', n.display_name, 'avatar_url', n.avatar_url,
               'score_total', n.score_total, 'score_twk', n.score_twk,
               'score_tiu', n.score_tiu, 'score_tkp', n.score_tkp,
               'passed', n.passed, 'is_me', n.is_me
             ) order by n.rn)
      from named n
      where n.rn <= greatest(1, least(coalesce(p_limit, 50), 200))
    ), '[]'::jsonb),
    'me', (
      select jsonb_build_object(
               'rank', n.rnk, 'name', n.display_name, 'avatar_url', n.avatar_url,
               'score_total', n.score_total, 'score_twk', n.score_twk,
               'score_tiu', n.score_tiu, 'score_tkp', n.score_tkp,
               'passed', n.passed, 'is_me', true)
      from named n where n.is_me
    )
  );
$$;

-- ---------------------------------------------------------------------------
-- Admin
-- ---------------------------------------------------------------------------
create or replace function public.admin_set_role(p_user_id uuid, p_role public.user_role)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  if p_user_id = auth.uid() and p_role <> 'admin' then
    raise exception 'FORBIDDEN' using detail = 'Admin tidak bisa mencabut perannya sendiri.';
  end if;
  update public.profiles set role = p_role where id = p_user_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Hak eksekusi
-- ---------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon;

revoke execute on function public._finalize_attempt(uuid, public.attempt_status) from authenticated;
revoke execute on function public.finalize_expired_attempts() from authenticated;
revoke execute on function public.handle_new_user() from authenticated;
revoke execute on function public.set_updated_at() from authenticated;

grant execute on function public.is_admin() to authenticated;
grant execute on function public.can_access_package(uuid) to authenticated;
grant execute on function public.start_attempt(uuid) to authenticated;
grant execute on function public.get_attempt_questions(uuid) to authenticated;
grant execute on function public.save_answer(uuid, uuid, uuid, boolean) to authenticated;
grant execute on function public.submit_attempt(uuid) to authenticated;
grant execute on function public.get_attempt_result(uuid) to authenticated;
grant execute on function public.get_attempt_review(uuid) to authenticated;
grant execute on function public.admin_set_role(uuid, public.user_role) to authenticated;
-- Leaderboard bisa dilihat pengunjung (nama sudah disamarkan).
grant execute on function public.get_leaderboard(uuid, int) to anon, authenticated;
-- is_admin & _grace_period dipakai di policy/fungsi lain.
grant execute on function public.is_admin() to anon;
grant execute on function public._grace_period() to anon, authenticated;
