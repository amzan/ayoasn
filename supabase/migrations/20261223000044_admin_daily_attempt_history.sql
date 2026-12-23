-- =============================================================================
-- AyoASN — Riwayat pengerjaan tryout harian untuk panel Statistik Admin (/admin).
-- Menampilkan tryout yang sudah selesai per hari (default hari ini WIB),
-- oleh siapa, dan jam berapa, dengan paginasi.
-- =============================================================================

create or replace function public.admin_daily_attempt_history(
  p_date   date default null,
  p_limit  int  default 50,
  p_offset int  default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today  date := (now() at time zone 'Asia/Jakarta')::date;
  v_date   date := coalesce(p_date, v_today);
  v_start  timestamptz := (v_date::timestamp at time zone 'Asia/Jakarta');
  v_end    timestamptz := ((v_date + 1)::timestamp at time zone 'Asia/Jakarta');
  v_limit  int := greatest(1, least(coalesce(p_limit, 50), 100));
  v_offset int := greatest(0, coalesce(p_offset, 0));
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;

  return (
    with matched as (
      select
        a.id as attempt_id,
        a.package_id,
        p.title as package_title,
        p.is_practice,
        coalesce(nullif(trim(a.full_name), ''), nullif(trim(pr.full_name), ''), split_part(u.email, '@', 1), 'Peserta') as user_name,
        u.email as user_email,
        coalesce(a.submitted_at, a.started_at) as finished_at,
        a.score_total,
        a.score_twk,
        a.score_tiu,
        a.score_tkp,
        a.passed,
        a.status::text as status
      from public.attempts a
      join public.packages p on p.id = a.package_id
      join auth.users u on u.id = a.user_id
      left join public.profiles pr on pr.id = a.user_id
      where a.status <> 'in_progress'
        and coalesce(a.submitted_at, a.started_at) >= v_start
        and coalesce(a.submitted_at, a.started_at) < v_end
    )
    select jsonb_build_object(
      'date', v_date::text,
      'today', v_today::text,
      'total', (select count(*)::int from matched),
      'rows', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'attempt_id', m.attempt_id,
            'package_id', m.package_id,
            'package_title', m.package_title,
            'is_practice', m.is_practice,
            'user_name', m.user_name,
            'user_email', m.user_email,
            'finished_at', m.finished_at,
            'score_total', m.score_total,
            'score_twk', m.score_twk,
            'score_tiu', m.score_tiu,
            'score_tkp', m.score_tkp,
            'passed', m.passed,
            'status', m.status
          )
          order by m.finished_at desc, m.attempt_id
        )
        from (
          select * from matched
          order by finished_at desc, attempt_id
          limit v_limit offset v_offset
        ) m
      ), '[]'::jsonb)
    )
  );
end;
$$;

revoke execute on function public.admin_daily_attempt_history(date, int, int) from public, anon;
grant execute on function public.admin_daily_attempt_history(date, int, int) to authenticated;
