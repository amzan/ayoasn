-- =============================================================================
-- AyoASN — Daftar peserta Tryout Akbar untuk panel admin (/admin/toakbar).
-- =============================================================================

create or replace function public.admin_list_event_registrations(
  p_event_id text,
  p_search   text default null,
  p_limit    int  default 25,
  p_offset   int  default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_q     text := nullif(trim(coalesce(p_search, '')), '');
  v_limit int  := greatest(1, least(coalesce(p_limit, 25), 100));
  v_pkg   uuid;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;

  select pk.id into v_pkg
  from public.events e
  join public.packages pk on pk.slug = e.package_slug
  where e.id = p_event_id;

  return (
    with matched as (
      select
        er.user_id,
        u.email,
        pr.full_name,
        er.registered_at
      from public.event_registrations er
      join auth.users u on u.id = er.user_id
      left join public.profiles pr on pr.id = er.user_id
      where er.event_id = p_event_id
        and (
          v_q is null
          or coalesce(pr.full_name, '') ilike '%' || v_q || '%'
          or coalesce(u.email, '') ilike '%' || v_q || '%'
        )
    )
    select jsonb_build_object(
      'total', (select count(*) from matched),
      'participants', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'user_id', m.user_id,
            'email', m.email,
            'full_name', m.full_name,
            'registered_at', m.registered_at,
            'attempt_id', att.id,
            'attempt_status', att.status
          )
          order by m.registered_at desc, m.user_id
        )
        from (
          select * from matched
          order by registered_at desc, user_id
          limit v_limit
          offset greatest(coalesce(p_offset, 0), 0)
        ) m
        left join lateral (
          select a.id, a.status
          from public.attempts a
          where v_pkg is not null
            and a.package_id = v_pkg
            and a.user_id = m.user_id
          order by a.started_at desc
          limit 1
        ) att on true
      ), '[]'::jsonb)
    )
  );
end;
$$;

revoke execute on function public.admin_list_event_registrations(text, text, int, int) from public, anon;
grant execute on function public.admin_list_event_registrations(text, text, int, int) to authenticated;
