-- =============================================================================
-- AyoASN — Notifikasi aktivitas di beranda menampilkan nama peserta.
-- Hanya nama depan + inisial nama belakang (mis. "Budi S."), tanpa email/ID.
-- Nama kosong → null (klien menampilkan "Seorang peserta").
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
      select jsonb_agg(jsonb_build_object('name', r.name, 'title', r.title, 'at', r.submitted_at) order by r.submitted_at desc)
      from (
        select
          nullif(
            initcap(left(split_part(n.full_name, ' ', 1), 20))
              || case when n.full_name like '% %'
                      then ' ' || upper(left(regexp_replace(n.full_name, '^.* ', ''), 1)) || '.'
                      else '' end,
            ''
          ) as name,
          p.title, a.submitted_at
        from public.attempts a
        join public.packages p on p.id = a.package_id and p.is_published
        join public.profiles pr on pr.id = a.user_id and pr.role = 'user'
        cross join lateral (
          select btrim(regexp_replace(coalesce(pr.full_name, ''), '\s+', ' ', 'g')) as full_name
        ) n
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
