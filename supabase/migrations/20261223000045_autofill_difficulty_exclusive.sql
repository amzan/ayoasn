-- =============================================================================
-- AyoASN — Isi otomatis paket berdasarkan level kesulitan soal (sedang, sulit,
-- sangat_sulit) dengan aturan eksklusif: soal yang sudah masuk ke paket lain
-- tidak akan diambil lagi.
-- =============================================================================

drop function if exists public.admin_autofill_package(uuid);

create or replace function public.admin_autofill_package(
  p_package_id uuid,
  p_difficulty text default null
)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  s          record;
  v_practice boolean;
  v_diff     text := nullif(trim(coalesce(p_difficulty, '')), '');
  v_pos      int;
  v_n        int;
  v_total    int := 0;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  if v_diff is not null and v_diff not in ('sedang', 'sulit', 'sangat_sulit') then
    raise exception 'INVALID_QUESTION_DATA' using detail = 'Level kesulitan harus sedang, sulit, atau sangat_sulit.';
  end if;
  select is_practice into v_practice from public.packages where id = p_package_id;
  if not found then
    raise exception 'PACKAGE_NOT_FOUND';
  end if;

  for s in
    select x ->> 'subtest' as subtest,
           greatest((x ->> 'question_count')::int - (x ->> 'assigned')::int, 0) as need
    from jsonb_array_elements(public._package_section_status(p_package_id)) x
  loop
    continue when s.need = 0;
    select coalesce(max(position), 0) into v_pos from public.package_questions where package_id = p_package_id;

    if v_practice then
      insert into public.package_questions (package_id, question_id, position)
      select p_package_id, c.id, v_pos + row_number() over ()
      from (
        select q.id
        from public.questions q
        where q.subtest = s.subtest::public.subtest
          and q.is_active
          and (v_diff is null or q.difficulty::text = v_diff)
          and not exists (
            select 1 from public.package_questions pq
            where pq.question_id = q.id
          )
        order by random()
        limit s.need
      ) c;
    else
      insert into public.package_questions (package_id, question_id, position)
      select p_package_id, c.id, v_pos + row_number() over (order by c.ord)
      from (
        with bank as (
          select q.id, q.topic_id,
                 exists (select 1 from public.package_questions pq
                         where pq.package_id = p_package_id and pq.question_id = q.id) as in_pkg
          from public.questions q
          where q.subtest = s.subtest::public.subtest
            and q.is_active
            and (v_diff is null or q.difficulty::text = v_diff)
            and (
              exists (select 1 from public.package_questions pq where pq.package_id = p_package_id and pq.question_id = q.id)
              or not exists (select 1 from public.package_questions pq where pq.question_id = q.id)
            )
        ),
        topic_weight as (
          select topic_id, count(*)::numeric as w,
                 count(*) filter (where in_pkg) as assigned
          from bank group by topic_id
        ),
        cand as (
          select b.id, t.w,
                 t.assigned + row_number() over (partition by b.topic_id order by random()) as k
          from bank b join topic_weight t on t.topic_id is not distinct from b.topic_id
          where not b.in_pkg
        )
        select id, row_number() over (
                 order by (k > 1),
                          (k - 0.5) / w,
                          random()
               ) as ord
        from cand
        order by ord
        limit s.need
      ) c;
    end if;
    get diagnostics v_n = row_count;
    v_total := v_total + v_n;
  end loop;
  return v_total;
end;
$$;

revoke execute on function public.admin_autofill_package(uuid, text) from public, anon;
grant execute on function public.admin_autofill_package(uuid, text) to authenticated;

-- ---------- Stok soal aktif yang belum dipakai oleh paket mana pun ----------
create or replace function public.admin_unused_question_stock()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;

  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'subtest', subtest::text,
        'difficulty', difficulty::text,
        'count', cnt
      )
    )
    from (
      select q.subtest, q.difficulty, count(*)::int as cnt
      from public.questions q
      where q.is_active
        and not exists (select 1 from public.package_questions pq where pq.question_id = q.id)
      group by q.subtest, q.difficulty
    ) s
  ), '[]'::jsonb);
end;
$$;

revoke execute on function public.admin_unused_question_stock() from public, anon;
grant execute on function public.admin_unused_question_stock() to authenticated;
