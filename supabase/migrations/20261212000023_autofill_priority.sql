-- =============================================================================
-- AyoASN — Isi otomatis paket dengan prioritas.
-- Paket tryout, per subtes:
--   1. soal yang belum dipasang di paket mana pun diutamakan,
--   2. lalu soal yang paling jarang dipasang,
--   3. setiap sub topik (topics) kebagian minimal satu soal, sisanya dibagi
--      sesuai proporsi jumlah soal aktif tiap sub topik di bank soal.
-- Paket latihan materi: cukup soal aktif acak sesuai subtes (TWK/TIU/TKP).
-- =============================================================================
create or replace function public.admin_autofill_package(p_package_id uuid)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  s          record;
  v_practice boolean;
  v_pos      int;
  v_n        int;
  v_total    int := 0;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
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
        select q.id from public.questions q
        where q.subtest = s.subtest::public.subtest and q.is_active
          and not exists (
            select 1 from public.package_questions pq
            where pq.package_id = p_package_id and pq.question_id = q.id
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
                         where pq.package_id = p_package_id and pq.question_id = q.id) as in_pkg,
                 (select count(*) from public.package_questions pq
                  where pq.question_id = q.id and pq.package_id <> p_package_id) as used
          from public.questions q
          where q.subtest = s.subtest::public.subtest and q.is_active
        ),
        topic_weight as (            -- bobot proporsi = jumlah soal aktif per sub topik
          select topic_id, count(*)::numeric as w,
                 count(*) filter (where in_pkg) as assigned
          from bank group by topic_id
        ),
        cand as (                    -- k = soal ke-k dari sub topik ini di paket (termasuk yang sudah ada)
          select b.id, b.used, t.w,
                 t.assigned + row_number() over (partition by b.topic_id order by b.used, random()) as k
          from bank b join topic_weight t on t.topic_id is not distinct from b.topic_id
          where not b.in_pkg
        )
        select id, row_number() over (
                 order by (k > 1),                        -- sub topik yang belum terwakili dulu
                          case when k = 1 then used end,  -- di antaranya: yang jarang dipakai dulu
                          (k - 0.5) / w,                  -- lalu bagi rata sesuai proporsi
                          used, random()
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
