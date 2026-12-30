-- =============================================================================
-- AyoASN — Unduh seluruh bank soal & ganti massal dari file Excel yang sudah direvisi.
--
-- Aturan penggantian (admin_replace_question_bank):
--  * Semua berhasil atau tidak ada yang berubah (satu transaksi).
--  * Hanya paket yang disebut di file yang diganti isinya; paket lain tidak disentuh.
--  * Baris dengan id_soal diperbarui di tempat, jadi jawaban & riwayat peserta tetap sah.
--  * Baris tanpa id_soal memakai soal yang isinya sama persis bila sudah ada, supaya
--    mengunggah file yang sama dua kali tidak menggandakan soal.
--  * Soal lama yang tidak ada lagi di file dilepas dari paketnya. Bila tidak dipakai paket
--    lain: dihapus, atau dinonaktifkan bila pernah dikerjakan peserta.
--  * Stok kurang tidak menggagalkan proses, hanya dilaporkan.
-- =============================================================================

-- Teks dibandingkan setelah spasi tepi dibuang dan \r\n disamakan menjadi \n, sama seperti pembaca Excel.
-- Ekspresinya sengaja ditulis langsung: fungsi pembantu jauh lebih lambat untuk ribuan soal.

-- Isi opsi satu soal dalam bentuk yang bisa dibandingkan.
create or replace function public._question_options_key(p_question_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_agg(jsonb_build_array(
           o.label::text, btrim(replace(coalesce(o.body, ''), E'\r\n', E'\n'), E' \t\r\n\u00a0'), btrim(replace(coalesce(o.image_url, ''), E'\r\n', E'\n'), E' \t\r\n\u00a0'), o.is_correct, o.weight
         ) order by o.label)
  from public.question_options o
  where o.question_id = p_question_id;
$$;

revoke execute on function public._question_options_key(uuid) from public, anon, authenticated;

-- Tanpa indeks ini, setiap soal/opsi yang dihapus memindai seluruh jawaban peserta (pemeriksaan foreign key).
create index if not exists attempt_answers_question_idx on public.attempt_answers (question_id);
create index if not exists attempt_answers_option_idx on public.attempt_answers (option_id);

-- Kesulitan paket dihitung sekali per paket untuk setiap perintah, bukan sekali per soal yang
-- dipasang/dilepas. Hasilnya sama; memasang ratusan soal sekaligus jadi jauh lebih cepat.
create or replace function public._trg_package_questions_difficulty_bulk()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pkg_id uuid;
begin
  for v_pkg_id in select distinct c.package_id from changed c loop
    perform public._recalc_package_difficulty(v_pkg_id);
  end loop;
  return null;
end;
$$;
revoke execute on function public._trg_package_questions_difficulty_bulk() from public, anon, authenticated;

drop trigger if exists package_questions_recalc_difficulty on public.package_questions;
create trigger package_questions_recalc_difficulty
  after update of package_id, question_id on public.package_questions
  for each row execute function public._trg_package_questions_difficulty();
drop trigger if exists package_questions_recalc_difficulty_ins on public.package_questions;
create trigger package_questions_recalc_difficulty_ins
  after insert on public.package_questions
  referencing new table as changed
  for each statement execute function public._trg_package_questions_difficulty_bulk();
drop trigger if exists package_questions_recalc_difficulty_del on public.package_questions;
create trigger package_questions_recalc_difficulty_del
  after delete on public.package_questions
  referencing old table as changed
  for each statement execute function public._trg_package_questions_difficulty_bulk();

-- ---------- Unduh: seluruh bank soal dalam satu potret data yang konsisten ----------
create or replace function public.admin_export_questions()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
set statement_timeout = '120s'
as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;

  return jsonb_build_object(
    'exported_at', now(),
    'packages', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'title', p.title, 'slug', p.slug) order by p.created_at, p.id)
      from public.packages p
    ), '[]'::jsonb),
    'questions', coalesce((
      with pkg as (
        select id, row_number() over (order by created_at, id) as rn from public.packages
      ),
      link as (
        select pq.question_id,
               jsonb_agg(pq.package_id order by pkg.rn) as package_ids,
               min(pkg.rn) as first_pkg,
               (array_agg(pq.position order by pkg.rn))[1] as first_pos
        from public.package_questions pq join pkg on pkg.id = pq.package_id
        group by pq.question_id
      )
      select jsonb_agg(jsonb_build_object(
               'id', q.id,
               'package_ids', coalesce(l.package_ids, '[]'::jsonb),
               'subtest', q.subtest,
               'topic', t.name,
               'difficulty', q.difficulty,
               'is_active', q.is_active,
               'body', q.body,
               'image_url', q.image_url,
               'explanation', q.explanation,
               'options', coalesce((
                 select jsonb_agg(jsonb_build_object(
                          'label', o.label, 'body', o.body, 'image_url', o.image_url,
                          'is_correct', o.is_correct, 'weight', o.weight
                        ) order by o.label)
                 from public.question_options o where o.question_id = q.id
               ), '[]'::jsonb)
             ) order by l.first_pkg nulls last, (l.first_pkg is null and not q.is_active),
                        q.subtest, l.first_pos, q.created_at, q.id)
      from public.questions q
      left join link l on l.question_id = q.id
      left join public.topics t on t.id = q.topic_id
    ), '[]'::jsonb)
  );
end;
$$;

revoke execute on function public.admin_export_questions() from public, anon;
grant execute on function public.admin_export_questions() to authenticated;

-- ---------- Ganti massal ----------
-- p_rows: [{ row, id?, package_ids: [uuid], subtest, topic?, difficulty?, is_active?, body,
--            image_url?, explanation?, options: [...] }]
-- p_commit = false: dijalankan penuh lalu dibatalkan, sehingga laporan pratinjau = hasil sebenarnya.
-- p_expect: laporan pratinjau yang disetujui admin. Bila hasilnya kini berbeda (data berubah
--           di antaranya), proses dibatalkan dengan BANK_CHANGED.
create or replace function public.admin_replace_question_bank(
  p_rows        jsonb,
  p_commit      boolean default false,
  p_expect      jsonb default null,
  p_exported_at timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
set statement_timeout = '120s'
as $$
declare
  -- Angka yang bisa bergeser karena peserta sedang ujian; tidak ikut dibandingkan dengan p_expect.
  c_volatile  constant text[] := array['active_attempts', 'history_changed', 'archived', 'deleted'];
  r           record;
  v_q         public.questions%rowtype;
  v_row_no    text;
  v_sub       public.subtest;
  v_topic     uuid;
  v_tname     text;
  v_diff      text;
  v_active    boolean;
  v_qid       uuid;
  v_key       jsonb;
  v_dup       text;
  v_known     uuid[];
  v_match     jsonb;
  v_same      boolean[]; -- per baris: isinya sama persis dengan soal ber-id yang sama
  v_used      uuid[] := '{}';
  v_pkgs      uuid[];
  v_lp        uuid[];
  v_lq        uuid[];
  v_gone      uuid[];
  v_archive   uuid[];
  v_delete    uuid[];
  v_before    jsonb;
  v_inserted  int := 0;
  v_updated   int := 0;
  v_unchanged int := 0;
  v_topics    int := 0;
  v_history   int := 0;
  v_stale     int := 0;
  v_attached  int := 0;
  v_detached  int := 0;
  v_n         int;
  v_report    jsonb;
  v_msg       text;
  v_detail    text;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception 'INVALID_QUESTION_DATA' using detail = 'Tidak ada baris soal di file.';
  end if;
  if jsonb_array_length(p_rows) > 10000 then
    raise exception 'INVALID_QUESTION_DATA' using detail = 'Maksimal 10.000 soal per file.';
  end if;

  begin
    -- Admin lain tidak bisa mengubah soal/isi paket selama proses; peserta tetap bisa membaca.
    lock table public.package_questions, public.questions in share row exclusive mode;

    select coalesce(array_agg(distinct p.pid::uuid), '{}') into v_pkgs
    from jsonb_array_elements(p_rows) e
    cross join lateral jsonb_array_elements_text(coalesce(e -> 'package_ids', '[]'::jsonb)) as p(pid);
    if (select count(*) from public.packages where id = any(v_pkgs)) <> cardinality(v_pkgs) then
      raise exception 'PACKAGE_NOT_FOUND';
    end if;

    select e ->> 'id' into v_dup
    from jsonb_array_elements(p_rows) e
    where e ->> 'id' is not null
    group by e ->> 'id' having count(*) > 1
    limit 1;
    if v_dup is not null then
      raise exception 'INVALID_QUESTION_DATA' using detail = format('id_soal %s dipakai lebih dari satu baris.', v_dup);
    end if;

    select coalesce(array_agg(q.id), '{}') into v_known
    from public.questions q
    where q.id in (select (e ->> 'id')::uuid from jsonb_array_elements(p_rows) e);

    with f as materialized (
      select t.k, t.e, (t.e ->> 'id')::uuid as id
      from jsonb_array_elements(p_rows) with ordinality as t(e, k)
      where t.e ->> 'id' is not null
    ),
    fo as materialized (
      select f.k, jsonb_agg(jsonb_build_array(
               x ->> 'label', btrim(replace(coalesce(x ->> 'body', ''), E'\r\n', E'\n'), E' \t\r\n\u00a0'), btrim(replace(coalesce(x ->> 'image_url', ''), E'\r\n', E'\n'), E' \t\r\n\u00a0'),
               coalesce((x ->> 'is_correct')::boolean, false), (x ->> 'weight')::smallint
             ) order by x ->> 'label') as key
      from f cross join lateral jsonb_array_elements(f.e -> 'options') x
      group by f.k
    ),
    qo as materialized (
      select o.question_id, jsonb_agg(jsonb_build_array(
               o.label::text, btrim(replace(coalesce(o.body, ''), E'\r\n', E'\n'), E' \t\r\n\u00a0'), btrim(replace(coalesce(o.image_url, ''), E'\r\n', E'\n'), E' \t\r\n\u00a0'), o.is_correct, o.weight
             ) order by o.label) as key
      from public.question_options o
      group by o.question_id
    ),
    same as materialized (
      select f.k
      from f
      join public.questions q on q.id = f.id
      join fo on fo.k = f.k
      join qo on qo.question_id = f.id and qo.key = fo.key
      left join public.topics t on t.id = q.topic_id
      where q.subtest::text = f.e ->> 'subtest'
        and btrim(replace(coalesce(t.name, ''), E'\r\n', E'\n'), E' \t\r\n\u00a0') = btrim(replace(coalesce(f.e ->> 'topic', ''), E'\r\n', E'\n'), E' \t\r\n\u00a0')
        and q.difficulty::text = coalesce(nullif(f.e ->> 'difficulty', ''), q.difficulty::text)
        and q.is_active = coalesce((f.e ->> 'is_active')::boolean, q.is_active)
        and btrim(replace(coalesce(q.body, ''), E'\r\n', E'\n'), E' \t\r\n\u00a0') = btrim(replace(coalesce(f.e ->> 'body', ''), E'\r\n', E'\n'), E' \t\r\n\u00a0')
        and btrim(replace(coalesce(q.image_url, ''), E'\r\n', E'\n'), E' \t\r\n\u00a0') = btrim(replace(coalesce(f.e ->> 'image_url', ''), E'\r\n', E'\n'), E' \t\r\n\u00a0')
        and btrim(replace(coalesce(q.explanation, ''), E'\r\n', E'\n'), E' \t\r\n\u00a0') = btrim(replace(coalesce(f.e ->> 'explanation', ''), E'\r\n', E'\n'), E' \t\r\n\u00a0')
    )
    select array_agg(same.k is not null order by g.k) into v_same
    from generate_series(1, jsonb_array_length(p_rows)) as g(k)
    left join same on same.k = g.k;

    -- Calon soal lama dengan teks yang sama untuk baris tanpa id_soal: nomor urut baris → [id soal].
    select coalesce(jsonb_object_agg(c.k, c.ids), '{}'::jsonb) into v_match
    from (
      with fresh as materialized (
        select t.k, t.e ->> 'body' as body, t.e ->> 'subtest' as subtest
        from jsonb_array_elements(p_rows) with ordinality as t(e, k)
        where t.e ->> 'id' is null or (t.e ->> 'id')::uuid <> all (v_known)
      ),
      old as materialized (
        select q.id, q.body, q.subtest::text as subtest, q.created_at
        from public.questions q
        where q.id <> all (v_known) and exists (select 1 from fresh)
      )
      select fresh.k, jsonb_agg(old.id order by old.created_at, old.id) as ids
      from fresh join old on old.body = fresh.body and old.subtest = fresh.subtest
      group by fresh.k
    ) c;

    select coalesce(jsonb_object_agg(x.package_id, x.n), '{}'::jsonb) into v_before
    from (select package_id, count(*) as n from public.package_questions group by package_id) x;

    -- 1) Isi soal.
    for r in select t.e, t.k from jsonb_array_elements(p_rows) with ordinality as t(e, k) order by t.k loop
      if v_same[r.k::int] then
        v_unchanged := v_unchanged + 1;
        v_used := v_used || (r.e ->> 'id')::uuid;
        continue;
      end if;
      v_row_no := coalesce(r.e ->> 'row', r.k::text);
      if coalesce(r.e ->> 'subtest', '') not in ('TWK', 'TIU', 'TKP') then
        raise exception 'INVALID_QUESTION_DATA'
          using detail = format('Baris %s: Subtes harus TWK, TIU, atau TKP.', v_row_no);
      end if;
      v_sub := (r.e ->> 'subtest')::public.subtest;
      v_diff := nullif(r.e ->> 'difficulty', '');
      v_active := (r.e ->> 'is_active')::boolean;

      v_topic := null;
      v_tname := nullif(btrim(replace(coalesce(r.e ->> 'topic', ''), E'\r\n', E'\n'), E' \t\r\n\u00a0'), '');
      if v_tname is not null then
        select t.id into v_topic from public.topics t
        where t.subtest = v_sub and lower(btrim(replace(coalesce(t.name, ''), E'\r\n', E'\n'), E' \t\r\n\u00a0')) = lower(v_tname)
        order by (t.name = v_tname) desc, t.id
        limit 1;
        if v_topic is null then
          insert into public.topics (subtest, name) values (v_sub, v_tname) returning id into v_topic;
          v_topics := v_topics + 1;
        end if;
      end if;

      select jsonb_agg(jsonb_build_array(
               x ->> 'label', btrim(replace(coalesce(x ->> 'body', ''), E'\r\n', E'\n'), E' \t\r\n\u00a0'), btrim(replace(coalesce(x ->> 'image_url', ''), E'\r\n', E'\n'), E' \t\r\n\u00a0'),
               coalesce((x ->> 'is_correct')::boolean, false), (x ->> 'weight')::smallint
             ) order by x ->> 'label')
      into v_key
      from jsonb_array_elements(r.e -> 'options') x;

      v_qid := (r.e ->> 'id')::uuid;
      if v_qid is null or v_qid <> all (v_known) then
        v_active := coalesce(v_active, true);
        v_qid := null;
        select x.id::uuid into v_qid
        from jsonb_array_elements_text(v_match -> r.k::text) with ordinality as x(id, n)
        where x.id::uuid <> all (v_used)
          and public._question_options_key(x.id::uuid) = v_key
        order by x.n
        limit 1;
      end if;

      v_q := null;
      if v_qid is not null then
        select * into v_q from public.questions where id = v_qid;
      end if;

      if v_qid is not null
         and v_q.subtest = v_sub
         and v_q.topic_id is not distinct from v_topic
         and v_q.difficulty::text = coalesce(v_diff, v_q.difficulty::text)
         and v_q.is_active = coalesce(v_active, v_q.is_active)
         and btrim(replace(coalesce(v_q.body, ''), E'\r\n', E'\n'), E' \t\r\n\u00a0') = btrim(replace(coalesce(r.e ->> 'body', ''), E'\r\n', E'\n'), E' \t\r\n\u00a0')
         and btrim(replace(coalesce(v_q.image_url, ''), E'\r\n', E'\n'), E' \t\r\n\u00a0') = btrim(replace(coalesce(r.e ->> 'image_url', ''), E'\r\n', E'\n'), E' \t\r\n\u00a0')
         and btrim(replace(coalesce(v_q.explanation, ''), E'\r\n', E'\n'), E' \t\r\n\u00a0') = btrim(replace(coalesce(r.e ->> 'explanation', ''), E'\r\n', E'\n'), E' \t\r\n\u00a0')
         and public._question_options_key(v_qid) is not distinct from v_key
      then
        v_unchanged := v_unchanged + 1;
      else
        if v_qid is null then
          v_inserted := v_inserted + 1;
        else
          v_updated := v_updated + 1;
          if v_q.updated_at > p_exported_at then
            v_stale := v_stale + 1;
          end if;
          if exists (select 1 from public.attempts a where a.question_order @> array[v_qid]) then
            v_history := v_history + 1;
          end if;
        end if;
        begin
          v_qid := public._admin_write_question(
            v_qid,
            (r.e - array['row', 'id', 'package_ids', 'topic']) || jsonb_build_object(
              'topic_id', v_topic,
              'difficulty', coalesce(v_diff, v_q.difficulty::text, 'sedang'),
              'is_active', coalesce(v_active, v_q.is_active, true)
            ),
            auth.uid()
          );
        exception when raise_exception then
          get stacked diagnostics v_msg = message_text, v_detail = pg_exception_detail;
          raise exception '%', v_msg using detail = format('Baris %s: %s', v_row_no, coalesce(nullif(v_detail, ''), v_msg));
        end;
      end if;
      v_used := v_used || v_qid;
    end loop;

    -- 2) Isi paket. Soal yang tetap ada mempertahankan posisinya; soal baru ditaruh di akhir.
    select coalesce(array_agg(p.pid::uuid order by t.k), '{}'),
           coalesce(array_agg(v_used[t.k::int] order by t.k), '{}')
    into v_lp, v_lq
    from jsonb_array_elements(p_rows) with ordinality as t(e, k)
    cross join lateral jsonb_array_elements_text(coalesce(t.e -> 'package_ids', '[]'::jsonb)) as p(pid);

    with d as (
      delete from public.package_questions pq
      where pq.package_id = any (v_pkgs)
        and not exists (
          select 1 from unnest(v_lp, v_lq) as l(pid, qid)
          where l.pid = pq.package_id and l.qid = pq.question_id
        )
      returning pq.question_id
    )
    select coalesce(array_agg(distinct d.question_id), '{}'), count(*) into v_gone, v_detached from d;

    insert into public.package_questions (package_id, question_id, position)
    select l.pid, l.qid, coalesce(m.pos, 0) + row_number() over (partition by l.pid order by l.k)
    from unnest(v_lp, v_lq) with ordinality as l(pid, qid, k)
    left join (
      select package_id, max(position) as pos from public.package_questions group by package_id
    ) m on m.package_id = l.pid
    where not exists (
      select 1 from public.package_questions pq where pq.package_id = l.pid and pq.question_id = l.qid
    )
    on conflict do nothing;
    get diagnostics v_attached = row_count;

    -- 3) Soal lama yang tidak ada lagi di file dan tidak dipakai paket mana pun.
    select coalesce(array_agg(g.qid) filter (where g.taken), '{}'),
           coalesce(array_agg(g.qid) filter (where not g.taken), '{}')
    into v_archive, v_delete
    from (
      select x.qid, exists (select 1 from public.attempts a where a.question_order @> array[x.qid]) as taken
      from unnest(v_gone) as x(qid)
      where x.qid <> all (v_used)
        and not exists (select 1 from public.package_questions pq where pq.question_id = x.qid)
    ) g;
    select count(*) into v_n from public.questions
    where id = any (v_archive || v_delete) and updated_at > p_exported_at;
    v_stale := v_stale + v_n;
    update public.questions set is_active = false where id = any (v_archive) and is_active;
    delete from public.questions where id = any (v_delete);

    -- 4) Laporan.
    v_report := jsonb_build_object(
      'total', jsonb_array_length(p_rows),
      'inserted', v_inserted,
      'updated', v_updated,
      'unchanged', v_unchanged,
      'topics_created', v_topics,
      'attached', v_attached,
      'detached', v_detached,
      'removed', cardinality(v_archive) + cardinality(v_delete),
      'archived', cardinality(v_archive),
      'deleted', cardinality(v_delete),
      'stale', v_stale,
      'history_changed', v_history,
      'active_attempts', (
        select count(*) from public.attempts
        where package_id = any (v_pkgs) and status = 'in_progress' and deadline_at > now()
      ),
      'packages', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'id', p.id, 'title', p.title, 'is_published', p.is_published,
                 'before', coalesce((v_before ->> p.id::text)::int, 0),
                 'after', (select count(*) from public.package_questions pq where pq.package_id = p.id),
                 'sections', public._package_section_status(p.id)
               ) order by p.created_at, p.id)
        from public.packages p where p.id = any (v_pkgs)
      ), '[]'::jsonb),
      'untouched', coalesce((
        select jsonb_agg(p.title order by p.created_at, p.id) from public.packages p where p.id <> all (v_pkgs)
      ), '[]'::jsonb)
    );

    if p_commit and p_expect is distinct from null
       and (v_report - c_volatile) is distinct from (p_expect - c_volatile) then
      raise exception 'BANK_CHANGED';
    end if;
    if not coalesce(p_commit, false) then
      raise exception 'DRY_RUN' using errcode = 'DRY01'; -- batalkan semua perubahan di blok ini
    end if;
  exception when sqlstate 'DRY01' then
    null;
  end;

  return v_report;
end;
$$;

revoke execute on function public.admin_replace_question_bank(jsonb, boolean, jsonb, timestamptz) from public, anon;
grant execute on function public.admin_replace_question_bank(jsonb, boolean, jsonb, timestamptz) to authenticated;
