-- =============================================================================
-- AyoASN — Label tingkat kesulitan pada butir soal (sedang, sulit, sangat_sulit)
-- & penilaian otomatis tingkat kesulitan paket berdasarkan proporsi soalnya.
-- =============================================================================

alter table public.questions
  add column if not exists difficulty public.difficulty_level not null default 'sedang';

create index if not exists questions_difficulty_idx on public.questions (difficulty);

-- ---------- Hitung ulang kesulitan paket berdasarkan proporsi soal di dalamnya ----------
-- Skor rata-rata tertimbang: sedang = 1, sulit = 2, sangat_sulit = 3.
-- * >= 2.25 : sangat_sulit
-- * >= 1.50 : sulit
-- * <  1.50 : sedang
create or replace function public._recalc_package_difficulty(p_package_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_total int;
  v_score numeric;
  v_diff  public.difficulty_level;
begin
  select
    count(*)::int,
    avg(
      case q.difficulty
        when 'sangat_sulit' then 3.0
        when 'sulit' then 2.0
        else 1.0
      end
    )
  into v_total, v_score
  from public.package_questions pq
  join public.questions q on q.id = pq.question_id
  where pq.package_id = p_package_id;

  if coalesce(v_total, 0) = 0 then
    v_diff := 'sedang';
  elsif v_score >= 2.25 then
    v_diff := 'sangat_sulit';
  elsif v_score >= 1.50 then
    v_diff := 'sulit';
  else
    v_diff := 'sedang';
  end if;

  update public.packages
  set difficulty = v_diff
  where id = p_package_id and difficulty is distinct from v_diff;
end;
$$;

revoke execute on function public._recalc_package_difficulty(uuid) from public, anon, authenticated;

create or replace function public._trg_package_questions_difficulty()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op in ('INSERT', 'UPDATE') then
    perform public._recalc_package_difficulty(new.package_id);
  end if;
  if tg_op in ('DELETE', 'UPDATE') and (tg_op = 'DELETE' or old.package_id is distinct from new.package_id) then
    perform public._recalc_package_difficulty(old.package_id);
  end if;
  return null;
end;
$$;

drop trigger if exists package_questions_recalc_difficulty on public.package_questions;
create trigger package_questions_recalc_difficulty
  after insert or update of package_id, question_id or delete on public.package_questions
  for each row execute function public._trg_package_questions_difficulty();

create or replace function public._trg_questions_difficulty()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pkg_id uuid;
begin
  for v_pkg_id in
    select distinct pq.package_id
    from public.package_questions pq
    where pq.question_id = new.id
  loop
    perform public._recalc_package_difficulty(v_pkg_id);
  end loop;
  return null;
end;
$$;

drop trigger if exists questions_recalc_difficulty on public.questions;
create trigger questions_recalc_difficulty
  after update of difficulty on public.questions
  for each row
  when (old.difficulty is distinct from new.difficulty)
  execute function public._trg_questions_difficulty();

-- Sinkronkan kesulitan semua paket yang sudah ada.
do $$
declare
  v_pkg_id uuid;
begin
  for v_pkg_id in select id from public.packages loop
    perform public._recalc_package_difficulty(v_pkg_id);
  end loop;
end $$;

-- ---------- Perbarui _admin_write_question agar menyimpan difficulty ----------
create or replace function public._admin_write_question(p_id uuid, p jsonb, p_uid uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sub      public.subtest;
  v_diff_txt text := coalesce(nullif(trim(p ->> 'difficulty'), ''), 'sedang');
  v_diff     public.difficulty_level;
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

  if v_diff_txt not in ('sedang', 'sulit', 'sangat_sulit') then
    raise exception 'INVALID_QUESTION_DATA' using detail = 'Tingkat kesulitan harus sedang, sulit, atau sangat_sulit.';
  end if;
  v_diff := v_diff_txt::public.difficulty_level;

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
    insert into public.questions (subtest, topic_id, difficulty, body, image_url, explanation, is_active, created_by)
    values (
      v_sub, v_topic, v_diff, p ->> 'body', v_img,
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
      difficulty  = v_diff,
      body        = p ->> 'body',
      image_url   = v_img,
      explanation = nullif(trim(coalesce(p ->> 'explanation', '')), ''),
      is_active   = coalesce((p ->> 'is_active')::boolean, is_active)
    where id = p_id;
    v_id := p_id;
  end if;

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

-- ---------- Admin: ubah tingkat kesulitan banyak soal sekaligus ----------
create or replace function public.admin_set_questions_difficulty(p_ids uuid[], p_difficulty text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids     uuid[];
  v_updated int := 0;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  if coalesce(p_difficulty, '') not in ('sedang', 'sulit', 'sangat_sulit') then
    raise exception 'INVALID_QUESTION_DATA' using detail = 'Tingkat kesulitan tidak valid.';
  end if;

  select coalesce(array_agg(distinct x), '{}') into v_ids
  from unnest(coalesce(p_ids, '{}')) as x
  where x is not null;

  if coalesce(array_length(v_ids, 1), 0) = 0 then
    return jsonb_build_object('updated', 0);
  end if;

  update public.questions
  set difficulty = p_difficulty::public.difficulty_level
  where id = any(v_ids);
  get diagnostics v_updated = row_count;

  return jsonb_build_object('updated', v_updated);
end;
$$;

revoke execute on function public.admin_set_questions_difficulty(uuid[], text) from public, anon;
grant execute on function public.admin_set_questions_difficulty(uuid[], text) to authenticated;

-- ---------- Perbarui admin_list_questions: + p_difficulty & output difficulty ----------
drop function if exists public.admin_list_questions(text, text, text, text, uuid, text, int, int);

create or replace function public.admin_list_questions(
  p_q           text default null,
  p_subtest     text default null,
  p_topic       text default null,
  p_status      text default null,
  p_paket       uuid default null,
  p_paket_count text default null,
  p_difficulty  text default null,
  p_limit       int  default 20,
  p_offset      int  default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_q      text := nullif(trim(coalesce(p_q, '')), '');
  v_limit  int  := greatest(1, least(coalesce(p_limit, 20), 100));
  v_offset int  := greatest(0, coalesce(p_offset, 0));
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;

  return (
    with base as (
      select
        q.id,
        q.subtest::text as subtest,
        q.difficulty::text as difficulty,
        q.body,
        q.image_url,
        q.is_active,
        q.updated_at,
        t.name as topic_name,
        (select count(*)::int from public.package_questions pq where pq.question_id = q.id) as package_count
      from public.questions q
      left join public.topics t on t.id = q.topic_id
      where (p_subtest is null or p_subtest = '' or q.subtest::text = p_subtest)
        and (p_difficulty is null or p_difficulty = '' or q.difficulty::text = p_difficulty)
        and (
          p_topic is null or p_topic = ''
          or (p_topic = 'none' and q.topic_id is null)
          or (p_topic <> 'none' and q.topic_id::text = p_topic)
        )
        and (
          p_status is null or p_status = ''
          or (p_status = 'aktif' and q.is_active = true)
          or (p_status = 'nonaktif' and q.is_active = false)
        )
        and (
          p_paket is null
          or exists (
            select 1 from public.package_questions pq2
            where pq2.question_id = q.id and pq2.package_id = p_paket
          )
        )
        and (v_q is null or q.body ilike '%' || v_q || '%')
    ),
    filtered as (
      select * from base
      where p_paket_count is null or p_paket_count = ''
        or (p_paket_count = '0'  and package_count = 0)
        or (p_paket_count = '1'  and package_count = 1)
        or (p_paket_count = '1+' and package_count >= 1)
        or (p_paket_count = '2+' and package_count >= 2)
    )
    select jsonb_build_object(
      'total', (select count(*)::int from filtered),
      'rows', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'id', f.id,
            'subtest', f.subtest,
            'difficulty', f.difficulty,
            'body', f.body,
            'image_url', f.image_url,
            'is_active', f.is_active,
            'updated_at', f.updated_at,
            'topic_name', f.topic_name,
            'package_count', f.package_count
          )
          order by f.updated_at desc, f.id
        )
        from (
          select * from filtered
          order by updated_at desc, id
          limit v_limit offset v_offset
        ) f
      ), '[]'::jsonb)
    )
  );
end;
$$;

revoke execute on function public.admin_list_questions(text, text, text, text, uuid, text, text, int, int) from public, anon;
grant execute on function public.admin_list_questions(text, text, text, text, uuid, text, text, int, int) to authenticated;
