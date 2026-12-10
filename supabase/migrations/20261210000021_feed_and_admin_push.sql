-- =============================================================================
-- AyoASN — Notifikasi artikel baru, tryout baru, dan tryout yang diselesaikan peserta lain,
-- plus push notification ke perangkat admin untuk order yang lunas.
-- Kabar umum dihitung saat dibaca (bukan satu baris per peserta), jadi tabel notifications tetap
-- hanya berisi notifikasi pribadi dan konten yang ditarik/dihapus otomatis hilang dari daftar.
-- =============================================================================

-- ---------- Waktu terbit paket ----------
alter table public.packages add column published_at timestamptz;
-- Paket yang sudah terbit tidak diumumkan ulang; updated_at (dipakai sitemap) tidak ikut berubah.
alter table public.packages disable trigger packages_updated_at;
update public.packages set published_at = created_at where is_published;
alter table public.packages enable trigger packages_updated_at;

-- Diisi sekali saat pertama terbit: draf → terbit lagi tidak membuat kabar baru.
create or replace function public._package_published_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.is_published and new.published_at is null then
    new.published_at := now();
  end if;
  return new;
end;
$$;
revoke execute on function public._package_published_at() from public, anon, authenticated;

create trigger packages_published_at
  before insert or update of is_published on public.packages
  for each row execute function public._package_published_at();

-- ---------- Daftar notifikasi ----------
-- Kabar umum setelah waktu ini dianggap belum dibaca (default: sejak migrasi / sejak mendaftar).
alter table public.profiles add column notifications_seen_at timestamptz not null default now();
create index attempts_submitted_idx on public.attempts (submitted_at desc) where status <> 'in_progress';

-- Notifikasi pribadi + kabar umum 30 hari terakhir, terbaru dulu.
create or replace function public.my_notifications()
returns table (id text, title text, body text, href text, at timestamptz, is_read boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (
    select pr.id as uid, pr.notifications_seen_at as seen from public.profiles pr where pr.id = (select auth.uid())
  ),
  own as (
    select n.id::text, n.title, n.body, n.href, n.created_at, n.read_at is not null
    from me join public.notifications n on n.user_id = me.uid
    order by n.created_at desc
    limit 30
  ),
  new_articles as (
    select 'artikel-' || a.id, 'Artikel baru', a.title, '/artikel/' || a.slug, a.published_at, a.published_at <= me.seen
    from me join public.articles a on a.published_at <= now() and a.published_at > now() - interval '30 days'
    order by a.published_at desc
    limit 10
  ),
  new_packages as (
    select 'tryout-' || p.id, 'Tryout baru', p.title, '/tryout/' || p.slug, p.published_at, p.published_at <= me.seen
    from me join public.packages p
      on p.is_published and not p.is_practice and p.published_at > now() - interval '30 days'
    order by p.published_at desc
    limit 10
  ),
  finished as (
    select 'selesai-' || a.id,
           coalesce(public._short_name(pr.full_name), 'Seorang peserta') || ' menyelesaikan tryout',
           format('%s dengan skor %s. Lihat peringkatnya.', p.title, coalesce(a.score_total, 0)),
           '/peringkat/' || p.id, a.submitted_at, a.submitted_at <= me.seen
    from me
    join public.attempts a
      on a.status <> 'in_progress' and a.submitted_at > now() - interval '30 days' and a.user_id <> me.uid
    join public.packages p on p.id = a.package_id and p.is_published and not p.is_practice
    join public.profiles pr on pr.id = a.user_id and pr.role = 'user'
    order by a.submitted_at desc
    limit 20
  )
  select * from own
  union all select * from new_articles
  union all select * from new_packages
  union all select * from finished
  order by 5 desc;
$$;
revoke execute on function public.my_notifications() from public, anon;
grant execute on function public.my_notifications() to authenticated;

create or replace function public.my_unread_count()
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::int from public.my_notifications() n where not n.is_read;
$$;
revoke execute on function public.my_unread_count() from public, anon;
grant execute on function public.my_unread_count() to authenticated;

create or replace function public.mark_notifications_read()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.notifications set read_at = now()
  where user_id = (select auth.uid()) and read_at is null;
  update public.profiles set notifications_seen_at = now() where id = (select auth.uid());
$$;

-- ---------- Push notification admin ----------
-- Satu baris per perangkat/browser. Tanpa policy: hanya lewat RPC di bawah dan service_role.
create table public.push_subscriptions (
  endpoint   text primary key check (endpoint like 'https://%' and length(endpoint) <= 2000),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  p256dh     text not null,
  auth       text not null,
  created_at timestamptz not null default now()
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
grant all on public.push_subscriptions to service_role;

create or replace function public.admin_save_push_subscription(p_endpoint text, p_p256dh text, p_auth text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  insert into public.push_subscriptions (endpoint, user_id, p256dh, auth)
  values (p_endpoint, (select auth.uid()), p_p256dh, p_auth)
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth;
end;
$$;

create or replace function public.admin_delete_push_subscription(p_endpoint text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id = (select auth.uid());
end;
$$;
revoke execute on function public.admin_save_push_subscription(text, text, text) from public, anon;
grant execute on function public.admin_save_push_subscription(text, text, text) to authenticated;
revoke execute on function public.admin_delete_push_subscription(text) from public, anon;
grant execute on function public.admin_delete_push_subscription(text) to authenticated;

-- Webhook dan halaman bayar bisa melunasi order yang sama bersamaan: kolom ini memastikan satu push per order.
alter table public.orders add column admin_notified_at timestamptz;

-- Klaim push untuk order lunas: isi pesan + perangkat admin, atau null bila sudah pernah diklaim.
create or replace function public.claim_paid_order_push(p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
begin
  update public.orders set admin_notified_at = now()
  where id = p_order_id and status = 'paid' and admin_notified_at is null
  returning * into v_order;
  if not found then
    return null;
  end if;
  return jsonb_build_object(
    'amount', v_order.amount,
    'buyer', (select full_name from public.profiles where id = v_order.user_id),
    'item', coalesce(
      (select title from public.bundles where id = v_order.bundle_id),
      (select title from public.packages where id = v_order.package_id)
    ),
    'devices', coalesce((
      select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
      from public.push_subscriptions s
      join public.profiles pr on pr.id = s.user_id and pr.role = 'admin'
    ), '[]'::jsonb)
  );
end;
$$;
revoke execute on function public.claim_paid_order_push(uuid) from public, anon, authenticated;
grant execute on function public.claim_paid_order_push(uuid) to service_role;
