-- =============================================================================
-- AyoASN — Aktivitas tryout terbaru untuk notifikasi di beranda
-- Hanya data sungguhan dan anonim: nama paket + waktu selesai, tanpa identitas peserta.
-- Admin tidak dihitung.
-- =============================================================================

create or replace function public.public_recent_activity()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'recent', coalesce((
      select jsonb_agg(jsonb_build_object('title', r.title, 'at', r.submitted_at) order by r.submitted_at desc)
      from (
        select p.title, a.submitted_at
        from public.attempts a
        join public.packages p on p.id = a.package_id and p.is_published
        join public.profiles pr on pr.id = a.user_id and pr.role = 'user'
        where a.status <> 'in_progress' and a.submitted_at > now() - interval '7 days'
        order by a.submitted_at desc
        limit 30
      ) r
    ), '[]'::jsonb),
    'week_users', (
      select count(distinct a.user_id)
      from public.attempts a
      join public.profiles pr on pr.id = a.user_id and pr.role = 'user'
      where a.started_at > now() - interval '7 days'
    )
  );
$$;

revoke execute on function public.public_recent_activity() from public;
grant execute on function public.public_recent_activity() to anon, authenticated;
