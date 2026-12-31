-- AyoASN — Import soal: tiap baris boleh membawa package_ids sendiri (kolom paket di template,
-- sama seperti file unduhan bank soal). p_package_id dipakai untuk baris yang kolom paketnya kosong.
create or replace function public.admin_import_questions(p_rows jsonb, p_package_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r          record;
  v_row_no   text;
  v_sub      public.subtest;
  v_topic    uuid;
  v_tname    text;
  v_qid      uuid;
  v_pkgs     uuid[];
  v_attached int := 0;
  v_inserted int := 0;
  v_topics   int := 0;
  v_msg      text;
  v_detail   text;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception 'INVALID_QUESTION_DATA' using detail = 'Tidak ada baris soal untuk diimpor.';
  end if;
  if jsonb_array_length(p_rows) > 1000 then
    raise exception 'INVALID_QUESTION_DATA' using detail = 'Maksimal 1.000 soal per sekali impor.';
  end if;
  if p_package_id is not null and not exists (select 1 from public.packages where id = p_package_id) then
    raise exception 'PACKAGE_NOT_FOUND';
  end if;

  for r in select e, k from jsonb_array_elements(p_rows) with ordinality as t(e, k) loop
    v_row_no := coalesce(r.e ->> 'row', r.k::text);
    begin
      v_topic := null;
      v_tname := nullif(trim(coalesce(r.e ->> 'topic', '')), '');
      if v_tname is not null and coalesce(r.e ->> 'subtest', '') in ('TWK', 'TIU', 'TKP') then
        v_sub := (r.e ->> 'subtest')::public.subtest;
        select id into v_topic from public.topics
        where subtest = v_sub and lower(name) = lower(v_tname);
        if v_topic is null then
          insert into public.topics (subtest, name) values (v_sub, v_tname) returning id into v_topic;
          v_topics := v_topics + 1;
        end if;
      end if;

      v_qid := public._admin_write_question(
        null,
        (r.e - array['topic', 'row', 'id', 'package_ids']) || jsonb_build_object('topic_id', v_topic),
        auth.uid()
      );
    exception when raise_exception then
      get stacked diagnostics v_msg = message_text, v_detail = pg_exception_detail;
      raise exception '%', v_msg using detail = format('Baris %s: %s', v_row_no, coalesce(nullif(v_detail, ''), v_msg));
    end;

    v_inserted := v_inserted + 1;
    select coalesce(array_agg(distinct p.pid::uuid), '{}') into v_pkgs
    from jsonb_array_elements_text(coalesce(r.e -> 'package_ids', '[]'::jsonb)) as p(pid);
    if cardinality(v_pkgs) = 0 and p_package_id is not null then
      v_pkgs := array[p_package_id];
    end if;
    if cardinality(v_pkgs) > 0 then
      if (select count(*) from public.packages where id = any (v_pkgs)) <> cardinality(v_pkgs) then
        raise exception 'PACKAGE_NOT_FOUND';
      end if;
      insert into public.package_questions (package_id, question_id, position)
      select x.pid, v_qid,
             coalesce((select max(pq.position) from public.package_questions pq where pq.package_id = x.pid), 0) + 1
      from unnest(v_pkgs) as x(pid);
      v_attached := v_attached + 1;
    end if;
  end loop;

  return jsonb_build_object(
    'inserted', v_inserted,
    'attached', v_attached,
    'topics_created', v_topics
  );
end;
$$;
