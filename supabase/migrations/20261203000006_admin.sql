-- =============================================================================
-- AyoASN — RPC admin (bank soal, paket, pengguna, statistik)
-- Semua fungsi memeriksa is_admin() di dalam fungsi (bukan hanya di UI) dan
-- menulis secara atomik: satu panggilan = satu transaksi.
--
-- Kode error tambahan:
--   INVALID_QUESTION_DATA, INVALID_PACKAGE_DATA, QUESTION_NOT_FOUND,
--   QUESTION_IN_USE, PACKAGE_IN_USE, SLUG_TAKEN, USER_NOT_FOUND
-- Rincian (mis. "Baris 4: kunci jawaban harus tepat satu") dikirim di DETAIL.
-- =============================================================================

-- Mencari soal yang pernah dipakai di percobaan (untuk mencegah hapus / ubah subtes).
create index if not exists attempts_question_order_gin on public.attempts using gin (question_order);

-- Batas ukuran & tipe file gambar soal (SVG ditolak: bisa memuat skrip).
update storage.buckets
set file_size_limit = 2097152,
    allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp', 'image/gif']
where id = 'question-images';

-- ---------------------------------------------------------------------------
-- Internal: validasi + tulis satu soal beserta opsinya.
-- p jsonb: { subtest, topic_id?, body, image_url?, explanation?, is_active?,
--            options: [{ label, body, image_url?, is_correct?, weight? }] }
-- ---------------------------------------------------------------------------
create or replace function public._admin_write_question(p_id uuid, p jsonb, p_uid uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sub      public.subtest;
  v_opts     jsonb := p -> 'options';
  v_n        int;
  v_labels   text[];
  v_topic    uuid;
  v_img      text := nullif(trim(coalesce(p ->> 'image_url', '')), '');
  v_old_sub  public.subtest;
  v_id       uuid;
  v_bad      text;
begin
  if coalesce(p ->> 'subtest', '') not in ('TWK', 'TIU', 'TKP') then
    raise exception 'INVALID_QUESTION_DATA' using detail = 'Subtes harus TWK, TIU, atau TKP.';
  end if;
  v_sub := (p ->> 'subtest')::public.subtest;

  if length(trim(coalesce(p ->> 'body', ''))) = 0 then
    raise exception 'INVALID_QUESTION_DATA' using detail = 'Teks soal wajib diisi.';
  end if;
  if v_img is not null and v_img !~ '^https?://' then
    raise exception 'INVALID_QUESTION_DATA' using detail = 'URL gambar soal harus diawali http:// atau https://.';
  end if;

  if jsonb_typeof(v_opts) is distinct from 'array' then
    raise exception 'INVALID_QUESTION_DATA' using detail = 'Opsi jawaban wajib diisi.';
  end if;
  v_n := jsonb_array_length(v_opts);
  if v_n < 2 or v_n > 5 then
    raise exception 'INVALID_QUESTION_DATA' using detail = 'Jumlah opsi harus 2 sampai 5.';
  end if;

  select array_agg(e ->> 'label' order by k) into v_labels
  from jsonb_array_elements(v_opts) with ordinality as t(e, k);
  if v_labels is distinct from (array['A', 'B', 'C', 'D', 'E'])[1:v_n] then
    raise exception 'INVALID_QUESTION_DATA' using detail = 'Opsi harus berurutan mulai dari A tanpa lompatan.';
  end if;

  select e ->> 'label' into v_bad
  from jsonb_array_elements(v_opts) e
  where length(trim(coalesce(e ->> 'body', ''))) = 0
    and length(trim(coalesce(e ->> 'image_url', ''))) = 0
  limit 1;
  if v_bad is not null then
    raise exception 'INVALID_QUESTION_DATA' using detail = format('Opsi %s kosong (isi teks atau gambar).', v_bad);
  end if;

  select e ->> 'label' into v_bad
  from jsonb_array_elements(v_opts) e
  where length(trim(coalesce(e ->> 'image_url', ''))) > 0 and trim(e ->> 'image_url') !~ '^https?://'
  limit 1;
  if v_bad is not null then
    raise exception 'INVALID_QUESTION_DATA' using detail = format('URL gambar opsi %s tidak valid.', v_bad);
  end if;

  if v_sub = 'TKP' then
    select e ->> 'label' into v_bad
    from jsonb_array_elements(v_opts) e
    where coalesce(e ->> 'weight', '') not in ('1', '2', '3', '4', '5')
    limit 1;
    if v_bad is not null then
      raise exception 'INVALID_QUESTION_DATA' using detail = format('Bobot opsi %s harus bilangan 1–5.', v_bad);
    end if;
    if not exists (select 1 from jsonb_array_elements(v_opts) e where e ->> 'weight' = '5') then
      raise exception 'INVALID_QUESTION_DATA' using detail = 'Soal TKP harus punya satu opsi berbobot 5.';
    end if;
  else
    if (select count(*) from jsonb_array_elements(v_opts) e
        where coalesce((e ->> 'is_correct')::boolean, false)) <> 1 then
      raise exception 'INVALID_QUESTION_DATA' using detail = 'Soal TWK/TIU harus punya tepat satu kunci jawaban.';
    end if;
  end if;

  v_topic := nullif(p ->> 'topic_id', '')::uuid;
  if v_topic is not null and not exists (
    select 1 from public.topics where id = v_topic and subtest = v_sub
  ) then
    raise exception 'INVALID_QUESTION_DATA' using detail = 'Sub-materi tidak cocok dengan subtes.';
  end if;

  if p_id is null then
    insert into public.questions (subtest, topic_id, body, image_url, explanation, is_active, created_by)
    values (
      v_sub, v_topic, p ->> 'body', v_img,
      nullif(trim(coalesce(p ->> 'explanation', '')), ''),
      coalesce((p ->> 'is_active')::boolean, true),
      p_uid
    )
    returning id into v_id;
  else
    select subtest into v_old_sub from public.questions where id = p_id for update;
    if not found then
      raise exception 'QUESTION_NOT_FOUND';
    end if;
    if v_old_sub <> v_sub and exists (
      select 1 from public.attempts where question_order @> array[p_id]
    ) then
      raise exception 'QUESTION_IN_USE'
        using detail = 'Subtes soal yang sudah pernah dikerjakan peserta tidak bisa diubah.';
    end if;
    update public.questions set
      subtest     = v_sub,
      topic_id    = v_topic,
      body        = p ->> 'body',
      image_url   = v_img,
      explanation = nullif(trim(coalesce(p ->> 'explanation', '')), ''),
      is_active   = coalesce((p ->> 'is_active')::boolean, is_active)
    where id = p_id;
    v_id := p_id;
  end if;

  -- Opsi diperbarui di tempat (berdasarkan label) agar id opsi pada jawaban peserta tetap sah.
  insert into public.question_options (question_id, label, body, image_url, is_correct, weight)
  select
    v_id,
    e ->> 'label',
    coalesce(e ->> 'body', ''),
    nullif(trim(coalesce(e ->> 'image_url', '')), ''),
    case when v_sub = 'TKP' then false else coalesce((e ->> 'is_correct')::boolean, false) end,
    case when v_sub = 'TKP' then (e ->> 'weight')::smallint else null end
  from jsonb_array_elements(v_opts) e
  on conflict (question_id, label) do update set
    body       = excluded.body,
    image_url  = excluded.image_url,
    is_correct = excluded.is_correct,
    weight     = excluded.weight;

  delete from public.question_options
  where question_id = v_id and label <> all (v_labels);

  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Soal
-- ---------------------------------------------------------------------------
create or replace function public.admin_save_question(p_id uuid, p_data jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  return public._admin_write_question(p_id, p_data, auth.uid());
end;
$$;

-- Soal yang pernah dikerjakan tidak dihapus (riwayat & pembahasan peserta bergantung padanya):
-- nonaktifkan saja. Soal yang belum pernah dipakai dihapus beserta tautannya ke paket.
create or replace function public.admin_delete_question(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  if exists (select 1 from public.attempts where question_order @> array[p_id]) then
    raise exception 'QUESTION_IN_USE'
      using detail = 'Soal ini sudah pernah dikerjakan peserta. Nonaktifkan saja agar riwayat tetap utuh.';
  end if;
  delete from public.package_questions where question_id = p_id;
  delete from public.questions where id = p_id;
  if not found then
    raise exception 'QUESTION_NOT_FOUND';
  end if;
end;
$$;

-- Import massal: semua baris berhasil atau tidak ada yang tersimpan.
-- p_rows: [{ row?, subtest, topic?, body, image_url?, explanation?, options: [...] }]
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
  v_pos      int;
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

  select coalesce(max(position), 0) into v_pos
  from public.package_questions where package_id = p_package_id;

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
        (r.e - 'topic' - 'row') || jsonb_build_object('topic_id', v_topic),
        auth.uid()
      );
    exception when raise_exception then
      get stacked diagnostics v_msg = message_text, v_detail = pg_exception_detail;
      raise exception '%', v_msg using detail = format('Baris %s: %s', v_row_no, coalesce(nullif(v_detail, ''), v_msg));
    end;

    v_inserted := v_inserted + 1;
    if p_package_id is not null then
      v_pos := v_pos + 1;
      insert into public.package_questions (package_id, question_id, position)
      values (p_package_id, v_qid, v_pos);
    end if;
  end loop;

  return jsonb_build_object(
    'inserted', v_inserted,
    'attached', case when p_package_id is null then 0 else v_inserted end,
    'topics_created', v_topics
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Paket
-- ---------------------------------------------------------------------------
-- Jumlah soal aktif per subtes yang terpasang pada paket.
create or replace function public._package_section_status(p_package_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'subtest', ps.subtest,
           'question_count', ps.question_count,
           'passing_grade', ps.passing_grade,
           'correct_points', ps.correct_points,
           'assigned', (
             select count(*) from public.package_questions pq
             join public.questions q on q.id = pq.question_id
             where pq.package_id = ps.package_id and q.subtest = ps.subtest and q.is_active
           ),
           'assigned_inactive', (
             select count(*) from public.package_questions pq
             join public.questions q on q.id = pq.question_id
             where pq.package_id = ps.package_id and q.subtest = ps.subtest and not q.is_active
           )
         ) order by ps.sort_order), '[]'::jsonb)
  from public.package_sections ps
  where ps.package_id = p_package_id;
$$;

-- p_data: { category_id, slug, title, description?, difficulty, duration_minutes, is_premium,
--           price?, shuffle_questions, shuffle_options, passing_total?, is_published,
--           sections: [{ subtest, question_count, passing_grade, correct_points? }] }
create or replace function public.admin_save_package(p_id uuid, p_data jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id     uuid;
  v_secs   jsonb := p_data -> 'sections';
  v_slug   text := lower(trim(coalesce(p_data ->> 'slug', '')));
  v_bad    text;
  s        record;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;

  if length(trim(coalesce(p_data ->> 'title', ''))) = 0 then
    raise exception 'INVALID_PACKAGE_DATA' using detail = 'Judul paket wajib diisi.';
  end if;
  if v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then
    raise exception 'INVALID_PACKAGE_DATA' using detail = 'Slug hanya boleh huruf kecil, angka, dan tanda hubung.';
  end if;
  if exists (select 1 from public.packages where slug = v_slug and id is distinct from p_id) then
    raise exception 'SLUG_TAKEN';
  end if;
  if not exists (select 1 from public.categories where id = nullif(p_data ->> 'category_id', '')::uuid) then
    raise exception 'INVALID_PACKAGE_DATA' using detail = 'Kategori tidak ditemukan.';
  end if;

  if jsonb_typeof(v_secs) is distinct from 'array' or jsonb_array_length(v_secs) = 0 then
    raise exception 'INVALID_PACKAGE_DATA' using detail = 'Paket minimal memiliki satu subtes.';
  end if;
  if (select count(distinct e ->> 'subtest') from jsonb_array_elements(v_secs) e) <> jsonb_array_length(v_secs)
     or exists (select 1 from jsonb_array_elements(v_secs) e where coalesce(e ->> 'subtest', '') not in ('TWK', 'TIU', 'TKP')) then
    raise exception 'INVALID_PACKAGE_DATA' using detail = 'Subtes harus TWK/TIU/TKP dan tidak boleh ganda.';
  end if;

  select e ->> 'subtest' into v_bad
  from jsonb_array_elements(v_secs) e
  where coalesce((e ->> 'question_count')::int, 0) < 1
     or coalesce((e ->> 'passing_grade')::int, -1) < 0
     or coalesce((e ->> 'correct_points')::int, 5) < 1
     or (e ->> 'passing_grade')::int > (e ->> 'question_count')::int
          * case when e ->> 'subtest' = 'TKP' then 5 else coalesce((e ->> 'correct_points')::int, 5) end
  limit 1;
  if v_bad is not null then
    raise exception 'INVALID_PACKAGE_DATA'
      using detail = format('Pengaturan subtes %s tidak valid (jumlah soal ≥ 1, ambang batas 0 s.d. skor maksimal).', v_bad);
  end if;

  if p_id is null then
    insert into public.packages (category_id, slug, title) values
      ((p_data ->> 'category_id')::uuid, v_slug, trim(p_data ->> 'title'))
    returning id into v_id;
  else
    select id into v_id from public.packages where id = p_id for update;
    if v_id is null then
      raise exception 'PACKAGE_NOT_FOUND';
    end if;
  end if;

  update public.packages set
    category_id       = (p_data ->> 'category_id')::uuid,
    slug              = v_slug,
    title             = trim(p_data ->> 'title'),
    description       = nullif(trim(coalesce(p_data ->> 'description', '')), ''),
    difficulty        = coalesce(nullif(p_data ->> 'difficulty', ''), 'sedang')::public.difficulty_level,
    duration_minutes  = coalesce((p_data ->> 'duration_minutes')::int, 100),
    is_premium        = coalesce((p_data ->> 'is_premium')::boolean, false),
    price             = nullif(p_data ->> 'price', '')::int,
    shuffle_questions = coalesce((p_data ->> 'shuffle_questions')::boolean, false),
    shuffle_options   = coalesce((p_data ->> 'shuffle_options')::boolean, false),
    passing_total     = nullif(p_data ->> 'passing_total', '')::int,
    is_published      = coalesce((p_data ->> 'is_published')::boolean, false)
  where id = v_id;

  delete from public.package_sections where package_id = v_id;
  insert into public.package_sections (package_id, subtest, sort_order, question_count, passing_grade, correct_points)
  select v_id, (e ->> 'subtest')::public.subtest, k::int, (e ->> 'question_count')::int,
         (e ->> 'passing_grade')::int, coalesce((e ->> 'correct_points')::int, 5)
  from jsonb_array_elements(v_secs) with ordinality as t(e, k);

  -- Paket yang diterbitkan harus bisa langsung dikerjakan.
  if coalesce((p_data ->> 'is_published')::boolean, false) then
    for s in
      select x ->> 'subtest' as subtest, (x ->> 'question_count')::int as need, (x ->> 'assigned')::int as have
      from jsonb_array_elements(public._package_section_status(v_id)) x
    loop
      if s.have < s.need then
        raise exception 'PACKAGE_INCOMPLETE'
          using detail = format('Subtes %s membutuhkan %s soal aktif, baru ada %s. Simpan sebagai draf dulu, lalu lengkapi soalnya.',
                                s.subtest, s.need, s.have);
      end if;
    end loop;
  end if;

  return v_id;
end;
$$;

create or replace function public.admin_delete_package(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  if exists (select 1 from public.attempts where package_id = p_id) then
    raise exception 'PACKAGE_IN_USE'
      using detail = 'Paket ini sudah pernah dikerjakan peserta. Batalkan penerbitan saja agar riwayat tetap utuh.';
  end if;
  delete from public.packages where id = p_id;
  if not found then
    raise exception 'PACKAGE_NOT_FOUND';
  end if;
end;
$$;

create or replace function public.admin_list_packages()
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
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', p.id, 'slug', p.slug, 'title', p.title,
             'category', jsonb_build_object('id', c.id, 'name', c.name),
             'difficulty', p.difficulty, 'duration_minutes', p.duration_minutes,
             'is_premium', p.is_premium, 'price', p.price, 'is_published', p.is_published,
             'updated_at', p.updated_at,
             'sections', public._package_section_status(p.id),
             'attempts', (select count(*) from public.attempts a where a.package_id = p.id)
           ) order by c.sort_order, p.created_at desc), '[]'::jsonb)
    from public.packages p
    join public.categories c on c.id = p.category_id
  );
end;
$$;

create or replace function public.admin_package_status(p_package_id uuid)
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
  return public._package_section_status(p_package_id);
end;
$$;

-- Susun ulang posisi menjadi 1..n (urutan tetap) agar pemindahan naik/turun deterministik.
create or replace function public._renumber_package(p_package_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.package_questions pq
  set position = x.rn
  from (
    select pq2.question_id,
           row_number() over (order by pq2.position, q.created_at, q.id) as rn
    from public.package_questions pq2
    join public.questions q on q.id = pq2.question_id
    where pq2.package_id = p_package_id
  ) x
  where pq.package_id = p_package_id and pq.question_id = x.question_id;
$$;

create or replace function public.admin_add_package_questions(p_package_id uuid, p_question_ids uuid[])
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pos int;
  v_n   int;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  if not exists (select 1 from public.packages where id = p_package_id) then
    raise exception 'PACKAGE_NOT_FOUND';
  end if;
  select coalesce(max(position), 0) into v_pos from public.package_questions where package_id = p_package_id;

  insert into public.package_questions (package_id, question_id, position)
  select p_package_id, t.qid, v_pos + t.k::int
  from unnest(p_question_ids) with ordinality as t(qid, k)
  where exists (select 1 from public.questions q where q.id = t.qid)
  on conflict (package_id, question_id) do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

create or replace function public.admin_remove_package_question(p_package_id uuid, p_question_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  delete from public.package_questions where package_id = p_package_id and question_id = p_question_id;
end;
$$;

-- p_direction: -1 = naik, 1 = turun (di dalam subtes yang sama).
create or replace function public.admin_move_package_question(p_package_id uuid, p_question_id uuid, p_direction int)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sub      public.subtest;
  v_pos      int;
  v_other    uuid;
  v_other_ps int;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  perform public._renumber_package(p_package_id);

  select q.subtest, pq.position into v_sub, v_pos
  from public.package_questions pq join public.questions q on q.id = pq.question_id
  where pq.package_id = p_package_id and pq.question_id = p_question_id;
  if not found then
    return;
  end if;

  select pq.question_id, pq.position into v_other, v_other_ps
  from public.package_questions pq join public.questions q on q.id = pq.question_id
  where pq.package_id = p_package_id and q.subtest = v_sub
    and case when p_direction < 0 then pq.position < v_pos else pq.position > v_pos end
  order by case when p_direction < 0 then -pq.position else pq.position end
  limit 1;
  if v_other is null then
    return;
  end if;

  update public.package_questions set position = v_other_ps
  where package_id = p_package_id and question_id = p_question_id;
  update public.package_questions set position = v_pos
  where package_id = p_package_id and question_id = v_other;
end;
$$;

-- Lengkapi kekurangan tiap subtes dengan soal aktif acak dari bank yang belum ada di paket.
create or replace function public.admin_autofill_package(p_package_id uuid)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  s       record;
  v_pos   int;
  v_n     int;
  v_total int := 0;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  if not exists (select 1 from public.packages where id = p_package_id) then
    raise exception 'PACKAGE_NOT_FOUND';
  end if;

  for s in
    select x ->> 'subtest' as subtest,
           greatest((x ->> 'question_count')::int - (x ->> 'assigned')::int, 0) as need
    from jsonb_array_elements(public._package_section_status(p_package_id)) x
  loop
    continue when s.need = 0;
    select coalesce(max(position), 0) into v_pos from public.package_questions where package_id = p_package_id;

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
    get diagnostics v_n = row_count;
    v_total := v_total + v_n;
  end loop;
  return v_total;
end;
$$;

-- ---------------------------------------------------------------------------
-- Pengguna & akses premium
-- ---------------------------------------------------------------------------
create or replace function public.admin_list_users(p_search text default null, p_limit int default 20, p_offset int default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_q     text := nullif(trim(coalesce(p_search, '')), '');
  v_limit int := greatest(1, least(coalesce(p_limit, 20), 100));
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;

  return (
    with matched as (
      select pr.id, pr.full_name, pr.avatar_url, pr.role, pr.created_at, u.email
      from public.profiles pr
      join auth.users u on u.id = pr.id
      where v_q is null
         or pr.full_name ilike '%' || v_q || '%'
         or u.email ilike '%' || v_q || '%'
    )
    select jsonb_build_object(
      'total', (select count(*) from matched),
      'users', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'id', m.id, 'email', m.email, 'full_name', m.full_name, 'avatar_url', m.avatar_url,
                 'role', m.role, 'created_at', m.created_at,
                 'attempts', (select count(*) from public.attempts a where a.user_id = m.id and a.status <> 'in_progress'),
                 'access', coalesce((
                   select jsonb_agg(jsonb_build_object(
                            'package_id', pa.package_id, 'title', pk.title,
                            'granted_at', pa.granted_at, 'expires_at', pa.expires_at,
                            'active', pa.expires_at is null or pa.expires_at > now()
                          ) order by pa.granted_at desc)
                   from public.package_access pa join public.packages pk on pk.id = pa.package_id
                   where pa.user_id = m.id
                 ), '[]'::jsonb)
               ) order by m.created_at desc)
        from (select * from matched order by created_at desc limit v_limit offset greatest(coalesce(p_offset, 0), 0)) m
      ), '[]'::jsonb)
    )
  );
end;
$$;

create or replace function public.admin_grant_access(p_user_id uuid, p_package_id uuid, p_expires_at timestamptz default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  if not exists (select 1 from public.profiles where id = p_user_id) then
    raise exception 'USER_NOT_FOUND';
  end if;
  if not exists (select 1 from public.packages where id = p_package_id) then
    raise exception 'PACKAGE_NOT_FOUND';
  end if;
  insert into public.package_access (user_id, package_id, granted_by, granted_at, expires_at)
  values (p_user_id, p_package_id, auth.uid(), now(), p_expires_at)
  on conflict (user_id, package_id) do update
    set granted_by = excluded.granted_by, granted_at = excluded.granted_at, expires_at = excluded.expires_at;
end;
$$;

create or replace function public.admin_revoke_access(p_user_id uuid, p_package_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  delete from public.package_access where user_id = p_user_id and package_id = p_package_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Statistik
-- ---------------------------------------------------------------------------
create or replace function public.admin_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Jakarta')::date;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;

  return jsonb_build_object(
    'users', (select count(*) from public.profiles),
    'new_users_7d', (select count(*) from public.profiles where created_at >= now() - interval '7 days'),
    'questions', (
      select jsonb_build_object(
        'TWK', count(*) filter (where subtest = 'TWK' and is_active),
        'TIU', count(*) filter (where subtest = 'TIU' and is_active),
        'TKP', count(*) filter (where subtest = 'TKP' and is_active),
        'inactive', count(*) filter (where not is_active)
      ) from public.questions
    ),
    'packages', (
      select jsonb_build_object(
        'total', count(*),
        'published', count(*) filter (where is_published),
        'premium', count(*) filter (where is_premium)
      ) from public.packages
    ),
    'attempts', (
      select jsonb_build_object(
        'finished', count(*) filter (where status <> 'in_progress'),
        'in_progress', count(*) filter (where status = 'in_progress'),
        'passed', count(*) filter (where status <> 'in_progress' and passed),
        'avg_total', round(avg(score_total) filter (where status <> 'in_progress'), 1)
      ) from public.attempts
    ),
    'daily', (
      select jsonb_agg(jsonb_build_object(
               'date', d::date,
               'attempts', (
                 select count(*) from public.attempts a
                 where a.status <> 'in_progress'
                   and (a.submitted_at at time zone 'Asia/Jakarta')::date = d::date
               ),
               'new_users', (
                 select count(*) from public.profiles pr
                 where (pr.created_at at time zone 'Asia/Jakarta')::date = d::date
               )
             ) order by d)
      from generate_series(v_today - 13, v_today, interval '1 day') as d
    ),
    'by_package', coalesce((
      select jsonb_agg(x order by (x ->> 'attempts')::int desc)
      from (
        select jsonb_build_object(
                 'id', p.id, 'title', p.title,
                 'attempts', count(a.id),
                 'participants', count(distinct a.user_id),
                 'avg_total', round(avg(a.score_total), 1),
                 'avg_twk', round(avg(a.score_twk), 1),
                 'avg_tiu', round(avg(a.score_tiu), 1),
                 'avg_tkp', round(avg(a.score_tkp), 1),
                 'best_total', max(a.score_total),
                 'pass_rate', round(100.0 * count(*) filter (where a.passed) / nullif(count(a.id), 0), 1)
               ) as x
        from public.packages p
        join public.attempts a on a.package_id = p.id and a.status <> 'in_progress'
        group by p.id, p.title
        order by count(a.id) desc
        limit 20
      ) t
    ), '[]'::jsonb),
    -- Soal TWK/TIU dengan persentase benar terendah (minimal 5 peserta menjawab).
    'hardest', coalesce((
      select jsonb_agg(x order by (x ->> 'correct_rate')::numeric, (x ->> 'answered')::int desc)
      from (
        select jsonb_build_object(
                 'id', q.id, 'subtest', q.subtest, 'body', left(q.body, 160),
                 'answered', count(*),
                 'correct_rate', round(100.0 * count(*) filter (where o.is_correct) / count(*), 1)
               ) as x
        from public.attempt_answers ans
        join public.attempts a on a.id = ans.attempt_id and a.status <> 'in_progress'
        join public.question_options o on o.id = ans.option_id
        join public.questions q on q.id = ans.question_id and q.subtest <> 'TKP'
        group by q.id, q.subtest, q.body
        having count(*) >= 5
        order by count(*) filter (where o.is_correct)::numeric / count(*), count(*) desc
        limit 10
      ) t
    ), '[]'::jsonb)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Hak eksekusi. Supabase memberi EXECUTE ke anon pada fungsi baru secara default,
-- jadi dicabut ulang lalu diberikan hanya ke authenticated (fungsi tetap memeriksa admin).
-- ---------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon;
grant execute on function public.is_admin() to anon;
grant execute on function public._grace_period() to anon;
grant execute on function public.get_leaderboard(uuid, int) to anon;

revoke execute on function public._admin_write_question(uuid, jsonb, uuid) from authenticated;
revoke execute on function public._package_section_status(uuid) from authenticated;
revoke execute on function public._renumber_package(uuid) from authenticated;

grant execute on function public.admin_save_question(uuid, jsonb) to authenticated;
grant execute on function public.admin_delete_question(uuid) to authenticated;
grant execute on function public.admin_import_questions(jsonb, uuid) to authenticated;
grant execute on function public.admin_save_package(uuid, jsonb) to authenticated;
grant execute on function public.admin_delete_package(uuid) to authenticated;
grant execute on function public.admin_list_packages() to authenticated;
grant execute on function public.admin_package_status(uuid) to authenticated;
grant execute on function public.admin_add_package_questions(uuid, uuid[]) to authenticated;
grant execute on function public.admin_remove_package_question(uuid, uuid) to authenticated;
grant execute on function public.admin_move_package_question(uuid, uuid, int) to authenticated;
grant execute on function public.admin_autofill_package(uuid) to authenticated;
grant execute on function public.admin_list_users(text, int, int) to authenticated;
grant execute on function public.admin_grant_access(uuid, uuid, timestamptz) to authenticated;
grant execute on function public.admin_revoke_access(uuid, uuid) to authenticated;
grant execute on function public.admin_stats() to authenticated;
