-- =============================================================================
-- AyoASN — Pemantauan pemain Meowi Quest untuk admin (/admin/game). Hanya membaca.
-- "Sedang bermain" = sesi aktif yang memulai permainan, membuka tempat, atau menjawab
-- soal dalam 5 menit terakhir. Game tidak mencatat pemain yang hanya berjalan di peta.
-- =============================================================================

create or replace function public.admin_game_players()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today timestamptz := date_trunc('day', now() at time zone 'Asia/Jakarta') at time zone 'Asia/Jakarta';
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;

  return (
    with recent as (
      select s.*, s.status = 'active' and s.last_activity_at > now() - interval '5 minutes' as playing
      from game.sessions s
    ),
    shown as (
      select * from recent where playing
      union all
      (select * from recent where not playing order by last_activity_at desc limit 50)
    )
    select jsonb_build_object(
      'today_players', (select count(distinct user_id) from game.sessions where started_at >= v_today),
      'today_sessions', (select count(*) from game.sessions where started_at >= v_today),
      'sessions', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'id', s.id,
            'name', coalesce(nullif(trim(p.full_name), ''), split_part(u.email, '@', 1), 'Peserta'),
            'email', u.email,
            'playing', s.playing,
            'end_reason', s.end_reason,
            'coins', s.coins,
            'hearts', s.hearts,
            'answered', (select count(*) from game.attempts a where a.session_id = s.id and a.status not in ('active', 'void')),
            'place_total', s.place_total,
            'started_at', s.started_at,
            'last_activity_at', s.last_activity_at
          )
          order by s.last_activity_at desc, s.id
        )
        from shown s
        join auth.users u on u.id = s.user_id
        left join public.profiles p on p.id = s.user_id
      ), '[]'::jsonb)
    )
  );
end;
$$;

revoke execute on function public.admin_game_players() from public, anon;
grant execute on function public.admin_game_players() to authenticated;
