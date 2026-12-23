-- =============================================================================
-- AyoASN — Deteksi & filter soal duplikat di Bank Soal (/admin/soal).
-- Menambahkan p_duplicates_only pada admin_list_questions, mengelompokkan
-- duplikat bersebelahan berdasarkan teks soal ternormalisasi (case-insensitive).
-- =============================================================================

drop function if exists public.admin_list_questions(text, text, text, text, uuid, text, text, int, int);

create or replace function public.admin_list_questions(
  p_q               text    default null,
  p_subtest         text    default null,
  p_topic           text    default null,
  p_status          text    default null,
  p_paket           uuid    default null,
  p_paket_count     text    default null,
  p_difficulty      text    default null,
  p_duplicates_only boolean default false,
  p_limit           int     default 20,
  p_offset          int     default 0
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
  v_dups   boolean := coalesce(p_duplicates_only, false);
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;

  return (
    with normalized as (
      select
        q.id,
        q.subtest::text as subtest,
        q.difficulty::text as difficulty,
        q.body,
        q.image_url,
        q.is_active,
        q.updated_at,
        q.topic_id,
        lower(regexp_replace(trim(q.body), '\s+', ' ', 'g')) as norm_body
      from public.questions q
    ),
    dup_counts as (
      select
        n.*,
        count(*) over (partition by n.norm_body)::int as duplicate_count
      from normalized n
    ),
    base as (
      select
        d.id,
        d.subtest,
        d.difficulty,
        d.body,
        d.image_url,
        d.is_active,
        d.updated_at,
        d.norm_body,
        d.duplicate_count,
        t.name as topic_name,
        (select count(*)::int from public.package_questions pq where pq.question_id = d.id) as package_count
      from dup_counts d
      left join public.topics t on t.id = d.topic_id
      where (not v_dups or d.duplicate_count > 1)
        and (p_subtest is null or p_subtest = '' or d.subtest = p_subtest)
        and (p_difficulty is null or p_difficulty = '' or d.difficulty = p_difficulty)
        and (
          p_topic is null or p_topic = ''
          or (p_topic = 'none' and d.topic_id is null)
          or (p_topic <> 'none' and d.topic_id::text = p_topic)
        )
        and (
          p_status is null or p_status = ''
          or (p_status = 'aktif' and d.is_active = true)
          or (p_status = 'nonaktif' and d.is_active = false)
        )
        and (
          p_paket is null
          or exists (
            select 1 from public.package_questions pq2
            where pq2.question_id = d.id and pq2.package_id = p_paket
          )
        )
        and (v_q is null or d.body ilike '%' || v_q || '%')
    ),
    filtered as (
      select * from base
      where p_paket_count is null or p_paket_count = ''
        or (p_paket_count = '0'  and package_count = 0)
        or (p_paket_count = '1'  and package_count = 1)
        or (p_paket_count = '1+' and package_count >= 1)
        or (p_paket_count = '2+' and package_count >= 2)
    ),
    paged as (
      select * from filtered
      order by
        case when v_dups then norm_body else '' end asc,
        updated_at desc,
        id
      limit v_limit offset v_offset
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
            'package_count', f.package_count,
            'duplicate_count', f.duplicate_count
          )
          order by
            case when v_dups then f.norm_body else '' end asc,
            f.updated_at desc,
            f.id
        )
        from paged f
      ), '[]'::jsonb)
    )
  );
end;
$$;

revoke execute on function public.admin_list_questions(text, text, text, text, uuid, text, text, boolean, int, int) from public, anon;
grant execute on function public.admin_list_questions(text, text, text, text, uuid, text, text, boolean, int, int) to authenticated;
