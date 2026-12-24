-- =============================================================================
-- AyoASN — Ulasan & rating kepuasan model soal setelah tryout pertama selesai.
-- * Satu user hanya dapat memposting 1 kali (unique user_id).
-- * Muncul di pop up aktivitas beranda lewat public_recent_activity().
-- =============================================================================

create table if not exists public.tryout_reviews (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null unique references auth.users (id) on delete cascade,
  attempt_id uuid not null references public.attempts (id) on delete cascade,
  package_id uuid not null references public.packages (id) on delete cascade,
  rating     smallint not null check (rating between 1 and 5),
  comment    text not null default '' check (length(comment) <= 300),
  created_at timestamptz not null default now()
);

alter table public.tryout_reviews enable row level security;

create policy "tryout_reviews: baca milik sendiri atau admin" on public.tryout_reviews
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

grant select on public.tryout_reviews to authenticated;
grant all on public.tryout_reviews to service_role;

-- ---------- Peserta: kirim rating & komentar (maksimal 1x per user) ----------
create or replace function public.submit_tryout_review(
  p_attempt_id uuid,
  p_rating     int,
  p_comment    text default ''
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid        uuid := (select auth.uid());
  v_pkg_id     uuid;
  v_practice   boolean;
  v_comment    text := trim(coalesce(p_comment, ''));
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;
  if p_rating is null or p_rating < 1 or p_rating > 5 then
    raise exception 'INVALID_REVIEW_DATA';
  end if;
  if length(v_comment) > 300 then
    raise exception 'INVALID_REVIEW_DATA';
  end if;

  select a.package_id, p.is_practice
  into v_pkg_id, v_practice
  from public.attempts a
  join public.packages p on p.id = a.package_id
  where a.id = p_attempt_id
    and a.user_id = v_uid
    and a.status <> 'in_progress';

  if not found then
    raise exception 'ATTEMPT_NOT_FOUND';
  end if;
  if v_practice then
    raise exception 'FORBIDDEN';
  end if;
  if exists (select 1 from public.tryout_reviews where user_id = v_uid) then
    raise exception 'REVIEW_ALREADY_EXISTS';
  end if;

  insert into public.tryout_reviews (user_id, attempt_id, package_id, rating, comment)
  values (v_uid, p_attempt_id, v_pkg_id, p_rating::smallint, v_comment);
end;
$$;

revoke execute on function public.submit_tryout_review(uuid, int, text) from public, anon;
grant execute on function public.submit_tryout_review(uuid, int, text) to authenticated;

-- ---------- Pop up aktivitas beranda: + ulasan & rating model soal ----------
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
    'reviews', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', rv.name,
        'rating', rv.rating,
        'comment', rv.comment,
        'title', rv.title,
        'at', rv.created_at
      ) order by rv.created_at desc)
      from (
        select
          public._short_name(pr.full_name) as name,
          tr.rating,
          nullif(trim(tr.comment), '') as comment,
          p.title,
          tr.created_at
        from public.tryout_reviews tr
        join public.packages p on p.id = tr.package_id and p.is_published
        join public.profiles pr on pr.id = tr.user_id and pr.role = 'user'
        where tr.created_at > now() - interval '30 days'
        order by tr.created_at desc
        limit 15
      ) rv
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
