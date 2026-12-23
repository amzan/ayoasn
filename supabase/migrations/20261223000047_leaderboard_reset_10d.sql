-- =============================================================================
-- AyoASN — Reset otomatis papan peringkat tryout setiap 10 hari + notifikasi
-- ke peserta bahwa namanya hilang dari peringkat karena > 10 hari dan soal
-- tryout telah diperbarui oleh sistem.
-- =============================================================================

-- 1. Peringkat hanya menampilkan percobaan dalam 10 hari terakhir.
create or replace function public.get_leaderboard(p_package_id uuid, p_limit int default 50)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with best as (
    select distinct on (a.user_id)
      a.user_id, a.full_name as attempt_full_name, a.formation as attempt_formation,
      a.score_total, a.score_twk, a.score_tiu, a.score_tkp, a.passed, a.submitted_at
    from public.attempts a
    join public.packages p on p.id = a.package_id and (p.is_published or public.is_admin())
    where a.package_id = p_package_id
      and a.status <> 'in_progress'
      and coalesce(a.submitted_at, a.started_at) >= now() - interval '10 days'
    order by a.user_id, a.score_total desc, a.score_tkp desc, a.score_tiu desc, a.score_twk desc, a.submitted_at asc
  ),
  ranked as (
    select b.*,
      rank() over (order by b.score_total desc, b.score_tkp desc, b.score_tiu desc, b.score_twk desc) as rnk,
      row_number() over (order by b.score_total desc, b.score_tkp desc, b.score_tiu desc, b.score_twk desc, b.submitted_at asc) as rn
    from best b
  ),
  named as (
    select r.*,
      coalesce(nullif(trim(pr.full_name), ''), nullif(trim(r.attempt_full_name), ''), 'Peserta') as display_name,
      coalesce(nullif(trim(pr.formation), ''), nullif(trim(r.attempt_formation), '')) as formation,
      pr.avatar_url,
      (r.user_id = (select auth.uid())) as is_me
    from ranked r
    left join public.profiles pr on pr.id = r.user_id
  )
  select jsonb_build_object(
    'total_participants', (select count(*) from named),
    'entries', coalesce((
      select jsonb_agg(jsonb_build_object(
               'rank', n.rnk, 'name', n.display_name, 'formation', n.formation, 'avatar_url', n.avatar_url,
               'score_total', n.score_total, 'score_twk', n.score_twk,
               'score_tiu', n.score_tiu, 'score_tkp', n.score_tkp,
               'passed', n.passed, 'is_me', n.is_me
             ) order by n.rn)
      from named n
      where n.rn <= greatest(1, least(coalesce(p_limit, 50), 200))
    ), '[]'::jsonb),
    'me', (
      select jsonb_build_object(
               'rank', n.rnk, 'name', n.display_name, 'formation', n.formation, 'avatar_url', n.avatar_url,
               'score_total', n.score_total, 'score_twk', n.score_twk,
               'score_tiu', n.score_tiu, 'score_tkp', n.score_tkp,
               'passed', n.passed, 'is_me', true)
      from named n where n.is_me
    )
  );
$$;

-- 2. Fungsi kirim notifikasi ke peserta yang skornya > 10 hari (idempoten).
create or replace function public.notify_expired_leaderboard_entries()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count int := 0;
begin
  insert into public.notifications (user_id, title, body, href)
  select
    expired.user_id,
    format('Peringkat Direset: %s', expired.package_title),
    'Namamu di papan peringkat tryout ini telah hilang karena sudah lebih dari 10 hari dan soal tryout kini sudah diganti oleh sistem. Yuk kerjakan ulang untuk masuk peringkat terbaru!',
    '/tryout/' || expired.package_slug
  from (
    select
      a.user_id,
      a.package_id,
      p.title as package_title,
      p.slug as package_slug,
      max(coalesce(a.submitted_at, a.started_at)) as last_finished_at
    from public.attempts a
    join public.packages p on p.id = a.package_id
    where a.status <> 'in_progress'
      and p.is_published
      and not p.is_practice
    group by a.user_id, a.package_id, p.title, p.slug
    having max(coalesce(a.submitted_at, a.started_at)) < now() - interval '10 days'
  ) expired
  where not exists (
    select 1
    from public.notifications n
    where n.user_id = expired.user_id
      and n.href = '/tryout/' || expired.package_slug
      and n.title like 'Peringkat Direset:%'
      and n.created_at > expired.last_finished_at
  );

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke execute on function public.notify_expired_leaderboard_entries() from public, anon, authenticated;
grant execute on function public.notify_expired_leaderboard_entries() to service_role;

-- 3. Jalankan sekali untuk user yang sudah lewat 10 hari, & jadwalkan per jam via pg_cron jika tersedia.
select public.notify_expired_leaderboard_entries();

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    if exists (select 1 from cron.job where jobname = 'ayoasn-reset-leaderboard-notify') then
      perform cron.unschedule('ayoasn-reset-leaderboard-notify');
    end if;
    perform cron.schedule(
      'ayoasn-reset-leaderboard-notify',
      '0 * * * *',
      'select public.notify_expired_leaderboard_entries()'
    );
  end if;
end;
$$;
