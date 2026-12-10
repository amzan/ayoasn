-- =============================================================================
-- AyoASN — Pop up aktivitas beranda: + peringkat 1–5 dan pembelian terbaru
-- Dibaca publik (anon): nama selalu disingkat ("Budi S."), tanpa email, ID, atau nominal pembelian.
-- Akun admin tidak ditampilkan.
-- =============================================================================

-- "budi  santoso" → "Budi S."; kosong atau berisi alamat email → null (klien: "Seorang peserta").
create or replace function public._short_name(p_full_name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when n.v = '' or n.v like '%@%' then null
    else initcap(left(split_part(n.v, ' ', 1), 20))
      || case when n.v like '% %' then ' ' || upper(left(regexp_replace(n.v, '^.* ', ''), 1)) || '.' else '' end
  end
  from (select btrim(regexp_replace(coalesce(p_full_name, ''), '\s+', ' ', 'g')) as v) n;
$$;
revoke execute on function public._short_name(text) from public, anon, authenticated;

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
        select public._short_name(pr.full_name) as name, p.title, a.submitted_at
        from public.attempts a
        join public.packages p on p.id = a.package_id and p.is_published
        join public.profiles pr on pr.id = a.user_id and pr.role = 'user'
        where a.status <> 'in_progress' and a.submitted_at > now() - interval '7 days'
        order by a.submitted_at desc
        limit 30
      ) r
    ), '[]'::jsonb),
    -- Skor terbaik tiap peserta dari semua tryout (tanpa Latihan Materi); urutan seri sama dengan get_leaderboard.
    'top', coalesce((
      select jsonb_agg(jsonb_build_object('rank', t.rn, 'name', t.name, 'score', t.score_total) order by t.rn)
      from (
        select public._short_name(b.full_name) as name, b.score_total,
               row_number() over (
                 order by b.score_total desc, b.score_tkp desc, b.score_tiu desc, b.score_twk desc, b.submitted_at asc
               ) as rn
        from (
          select distinct on (a.user_id)
            pr.full_name, a.score_total, a.score_tkp, a.score_tiu, a.score_twk, a.submitted_at
          from public.attempts a
          join public.packages p on p.id = a.package_id and p.is_published and not p.is_practice
          join public.profiles pr on pr.id = a.user_id and pr.role = 'user'
          where a.status <> 'in_progress' and a.score_total > 0
          order by a.user_id, a.score_total desc, a.score_tkp desc, a.score_tiu desc, a.score_twk desc, a.submitted_at asc
        ) b
        order by rn
        limit 5
      ) t
    ), '[]'::jsonb),
    'purchases', coalesce((
      select jsonb_agg(jsonb_build_object('name', o.name, 'title', o.title, 'at', o.paid_at) order by o.paid_at desc)
      from (
        select public._short_name(pr.full_name) as name, coalesce(b.title, p.title) as title, o.paid_at
        from public.orders o
        join public.profiles pr on pr.id = o.user_id and pr.role = 'user'
        left join public.packages p on p.id = o.package_id
        left join public.bundles b on b.id = o.bundle_id
        where o.status = 'paid' and o.paid_at > now() - interval '7 days'
        order by o.paid_at desc
        limit 10
      ) o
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
