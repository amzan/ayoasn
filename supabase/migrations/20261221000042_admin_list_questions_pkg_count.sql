-- =============================================================================
-- AyoASN — RPC admin_list_questions untuk mendukung filter jumlah paket soal
-- yang menggunakan setiap butir soal di halaman /admin/soal.
-- =============================================================================

create or replace function public.admin_list_questions(
  p_q           text default null,
  p_subtest     text default null,
  p_topic       text default null,
  p_status      text default null,
  p_paket       uuid default null,
  p_paket_count text default null,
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
        q.body,
        q.image_url,
        q.is_active,
        q.updated_at,
        t.name as topic_name,
        (select count(*)::int from public.package_questions pq where pq.question_id = q.id) as package_count
      from public.questions q
      left join public.topics t on t.id = q.topic_id
      where (p_subtest is null or p_subtest = '' or q.subtest::text = p_subtest)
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

revoke execute on function public.admin_list_questions(text, text, text, text, uuid, text, int, int) from public, anon;
grant execute on function public.admin_list_questions(text, text, text, text, uuid, text, int, int) to authenticated;
