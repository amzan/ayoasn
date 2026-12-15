-- =============================================================================
-- AyoASN — Acara tryout (Tryout Akbar 2026, halaman /toakbar).
-- * events: jadwal, kuota, dan diskon acara; paket acara dikenali dari slug-nya
--   (admin membuat paket gratis ber-slug itu di panel admin).
-- * event_registrations: kursi peserta (kuota dijaga register_event dengan kunci baris).
-- * start_attempt: paket acara hanya untuk peserta terdaftar, di jam acara, satu kali.
-- * create_order: diskon acara terpotong otomatis bagi peserta yang sudah menyelesaikan
--   paket acara, sampai discount_until. Potongan dicatat di orders.discount_amount.
-- =============================================================================

create table public.events (
  id               text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title            text not null,
  package_slug     text not null unique,
  starts_at        timestamptz not null,
  ends_at          timestamptz not null,
  quota            int not null check (quota > 0),
  discount_percent int not null default 0 check (discount_percent between 0 and 90),
  discount_until   timestamptz,
  created_at       timestamptz not null default now(),
  check (ends_at > starts_at)
);

insert into public.events (id, title, package_slug, starts_at, ends_at, quota, discount_percent, discount_until)
values ('toakbar-2026', 'Tryout Akbar 2026', 'tryout-akbar-2026',
        '2026-12-19 15:00:00+07', '2026-12-19 20:00:00+07', 500, 10, '2026-12-26 23:59:59+07')
on conflict (id) do nothing;

create table public.event_registrations (
  event_id      text not null references public.events (id) on delete cascade,
  user_id       uuid not null references auth.users (id) on delete cascade,
  registered_at timestamptz not null default now(),
  primary key (event_id, user_id)
);
create index event_registrations_user_idx on public.event_registrations (user_id);

alter table public.events enable row level security;
alter table public.event_registrations enable row level security;
create policy "events: baca semua" on public.events
  for select to anon, authenticated using (true);
create policy "event_registrations: baca milik sendiri" on public.event_registrations
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
-- Pendaftaran hanya lewat register_event.
grant select on public.events to anon, authenticated;
grant select on public.event_registrations to authenticated;
grant all on public.events, public.event_registrations to service_role;

alter table public.orders add column discount_amount int not null default 0 check (discount_amount >= 0);

-- Persen diskon acara yang berlaku untuk peserta: sudah menyelesaikan (submitted/expired) paket acara
-- dan belum lewat discount_until. Diambil yang terbesar bila ada beberapa acara.
create or replace function public._event_discount(p_user_id uuid)
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(max(e.discount_percent), 0)::int
  from public.events e
  join public.packages p on p.slug = e.package_slug
  where e.discount_percent > 0
    and now() <= e.discount_until
    and exists (
      select 1 from public.attempts a
      where a.user_id = p_user_id and a.package_id = p.id and a.status <> 'in_progress'
    );
$$;
revoke execute on function public._event_discount(uuid) from public, anon, authenticated;

-- Daftar acara (klaim kursi). Idempoten; ditolak bila kuota penuh atau acara sudah berakhir.
create or replace function public.register_event(p_event_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_event public.events;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;
  -- Kunci baris acara: pendaftaran bersamaan tidak bisa melewati kuota.
  select * into v_event from public.events where id = p_event_id for update;
  if not found then
    raise exception 'EVENT_NOT_FOUND';
  end if;
  if exists (select 1 from public.event_registrations where event_id = p_event_id and user_id = v_uid) then
    return;
  end if;
  if now() >= v_event.ends_at then
    raise exception 'EVENT_CLOSED';
  end if;
  if (select count(*) from public.event_registrations where event_id = p_event_id) >= v_event.quota then
    raise exception 'EVENT_FULL';
  end if;
  insert into public.event_registrations (event_id, user_id) values (p_event_id, v_uid);
end;
$$;
revoke execute on function public.register_event(text) from public, anon;
grant execute on function public.register_event(text) to authenticated;

-- Status acara untuk halaman publik: jadwal, fase (menurut jam server), kuota terisi,
-- paket (bila sudah terbit), dan status peserta yang sedang login.
create or replace function public.get_event_status(p_event_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid     uuid := (select auth.uid());
  v_event   public.events;
  v_pkg     uuid;
  v_attempt public.attempts;
  v_me      jsonb := null;
begin
  select * into v_event from public.events where id = p_event_id;
  if not found then
    return null;
  end if;
  select id into v_pkg from public.packages where slug = v_event.package_slug and is_published;

  if v_uid is not null then
    if v_pkg is not null then
      select * into v_attempt from public.attempts
      where user_id = v_uid and package_id = v_pkg
      order by started_at desc
      limit 1;
    end if;
    v_me := jsonb_build_object(
      'registered', exists (
        select 1 from public.event_registrations where event_id = p_event_id and user_id = v_uid
      ),
      'attempt_id', v_attempt.id,
      'attempt_status', v_attempt.status,
      'discount_percent', public._event_discount(v_uid)
    );
  end if;

  return jsonb_build_object(
    'id', v_event.id,
    'title', v_event.title,
    'starts_at', v_event.starts_at,
    'ends_at', v_event.ends_at,
    'phase', case
      when now() < v_event.starts_at then 'upcoming'
      when now() < v_event.ends_at then 'open'
      else 'ended'
    end,
    'quota', v_event.quota,
    'registered', (select count(*) from public.event_registrations where event_id = p_event_id),
    'package_id', v_pkg,
    'discount_percent', v_event.discount_percent,
    'discount_until', v_event.discount_until,
    'me', v_me
  );
end;
$$;
revoke execute on function public.get_event_status(text) from public;
grant execute on function public.get_event_status(text) to anon, authenticated;

-- ---------- start_attempt: + gerbang acara ----------
create or replace function public.start_attempt(p_package_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid      uuid := auth.uid();
  v_pkg      public.packages%rowtype;
  v_open     public.attempts%rowtype;
  s          record;
  v_ids      uuid[];
  v_order    uuid[] := '{}';
  v_opts     jsonb;
  v_id       uuid;
  v_event    public.events%rowtype;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  select * into v_pkg from public.packages where id = p_package_id;
  if not found or (not v_pkg.is_published and not public.is_admin()) then
    raise exception 'PACKAGE_NOT_FOUND';
  end if;
  if not public.can_access_package(p_package_id) then
    raise exception 'PREMIUM_REQUIRED';
  end if;

  -- Lanjutkan percobaan yang masih berjalan; tutup yang sudah lewat waktu.
  select * into v_open from public.attempts
  where user_id = v_uid and package_id = p_package_id and status = 'in_progress';
  if found then
    if now() <= v_open.deadline_at then
      return v_open.id;
    end if;
    perform public._finalize_attempt(v_open.id, 'expired');
  end if;

  -- Acara (Tryout Akbar): hanya peserta terdaftar, satu kali kesempatan, dimulai di jam acara.
  -- Percobaan yang sudah berjalan tetap bisa dilanjutkan (lihat di atas) meski jam acara sudah lewat.
  select * into v_event from public.events where package_slug = v_pkg.slug;
  if found and not public.is_admin() then
    if not exists (
      select 1 from public.event_registrations where event_id = v_event.id and user_id = v_uid
    ) then
      raise exception 'EVENT_NOT_REGISTERED';
    end if;
    if exists (
      select 1 from public.attempts where user_id = v_uid and package_id = p_package_id and status <> 'in_progress'
    ) then
      raise exception 'EVENT_ALREADY_DONE';
    end if;
    if now() < v_event.starts_at then
      raise exception 'EVENT_NOT_OPEN';
    end if;
    if now() >= v_event.ends_at then
      raise exception 'EVENT_CLOSED';
    end if;
  end if;

  -- Susun soal per subtes sesuai urutan & jumlah di package_sections.
  for s in
    select * from public.package_sections
    where package_id = p_package_id
    order by sort_order
  loop
    select array_agg(x.id order by x.rn) into v_ids
    from (
      select q.id,
             row_number() over (
               order by (case when v_pkg.shuffle_questions then random() end), pq.position, q.created_at, q.id
             ) as rn
      from public.package_questions pq
      join public.questions q on q.id = pq.question_id
      where pq.package_id = p_package_id
        and q.subtest = s.subtest
        and q.is_active
    ) x
    where x.rn <= s.question_count;

    if coalesce(array_length(v_ids, 1), 0) < s.question_count then
      raise exception 'PACKAGE_INCOMPLETE'
        using detail = format('Subtes %s membutuhkan %s soal aktif, tersedia %s.',
                              s.subtest, s.question_count, coalesce(array_length(v_ids, 1), 0));
    end if;
    v_order := v_order || v_ids;
  end loop;

  if coalesce(array_length(v_order, 1), 0) = 0 then
    raise exception 'PACKAGE_INCOMPLETE' using detail = 'Paket belum memiliki subtes.';
  end if;

  select jsonb_object_agg(
           t.qid::text,
           coalesce((
             select jsonb_agg(o.id order by (case when v_pkg.shuffle_options then random() end), o.label)
             from public.question_options o
             where o.question_id = t.qid
           ), '[]'::jsonb)
         )
  into v_opts
  from unnest(v_order) as t(qid);

  insert into public.attempts (user_id, package_id, deadline_at, question_order, option_order)
  values (v_uid, p_package_id, now() + make_interval(mins => v_pkg.duration_minutes), v_order, v_opts)
  on conflict (user_id, package_id) where status = 'in_progress' do nothing
  returning id into v_id;

  if v_id is null then
    -- Permintaan paralel (double-klik) sudah membuat percobaan lebih dulu.
    select id into v_id from public.attempts
    where user_id = v_uid and package_id = p_package_id and status = 'in_progress';
  end if;

  return v_id;
end;
$$;


-- ---------- create_order: + diskon acara ----------
create or replace function public.create_order(p_package_id uuid default null, p_bundle_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_title text;
  v_price int;
  v_id    uuid;
  v_cut   int := 0;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;
  if (p_package_id is null) = (p_bundle_id is null) then
    raise exception 'NOT_FOR_SALE';
  end if;

  if p_package_id is not null then
    select title, price into v_title, v_price
    from public.packages
    where id = p_package_id and is_published and is_premium and coalesce(price, 0) > 0;
    if not found then
      raise exception 'NOT_FOR_SALE';
    end if;
    if exists (
      select 1 from public.package_access
      where user_id = v_uid and package_id = p_package_id and (expires_at is null or expires_at > now())
    ) then
      raise exception 'ALREADY_OWNED';
    end if;
  else
    select title, price into v_title, v_price
    from public.bundles
    where id = p_bundle_id and is_active;
    if not found then
      raise exception 'NOT_FOR_SALE';
    end if;
    if public._owns_bundle(v_uid, p_bundle_id) then
      raise exception 'ALREADY_OWNED';
    end if;
  end if;

  -- Diskon acara (mis. 10% setelah menyelesaikan Tryout Akbar) terpotong otomatis.
  v_cut := (v_price * public._event_discount(v_uid) + 50) / 100;
  v_price := v_price - v_cut;

  select id into v_id
  from public.orders
  where user_id = v_uid and status = 'pending' and amount = v_price
    and package_id is not distinct from p_package_id and bundle_id is not distinct from p_bundle_id
    and created_at > now() - interval '1 day'
  order by created_at desc
  limit 1;
  if v_id is null then
    insert into public.orders (user_id, package_id, bundle_id, amount, discount_amount)
    values (v_uid, p_package_id, p_bundle_id, v_price, v_cut)
    returning id into v_id;
  end if;
  return jsonb_build_object('id', v_id, 'amount', v_price, 'title', v_title, 'discount_amount', v_cut);
end;
$$;

revoke execute on function public.create_order(uuid, uuid) from public, anon;
grant execute on function public.create_order(uuid, uuid) to authenticated;
