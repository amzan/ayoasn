-- =============================================================================
-- AyoASN — Affiliate
-- Setiap pengguna punya kode affiliate otomatis. Tautan ?ref=KODE disimpan di cookie, lalu saat
-- pengguna baru mendaftar ia dicatat sebagai rujukan (profiles.referred_by) tanpa mengetik kode.
-- Saat rujukan membeli paket bundel, perujuk mendapat komisi (persen diatur admin, default 20%).
-- Pencairan diajukan affiliator (minimal diatur admin, default Rp50.000), ditransfer admin di luar
-- sistem, lalu dicatat admin di sini.
-- =============================================================================

-- ---------- Pengaturan (satu baris) ----------
create table public.app_settings (
  id                   boolean primary key default true check (id),
  affiliate_rate       numeric(5,2) not null default 20 check (affiliate_rate between 0 and 100),
  affiliate_min_payout int not null default 50000 check (affiliate_min_payout >= 0),
  updated_at           timestamptz not null default now()
);
insert into public.app_settings (id) values (true) on conflict (id) do nothing;
create trigger app_settings_updated_at before update on public.app_settings
  for each row execute function public.set_updated_at();

alter table public.app_settings enable row level security;
create policy "app_settings: baca semua" on public.app_settings for select to anon, authenticated using (true);
grant select on public.app_settings to anon, authenticated;
grant all on public.app_settings to service_role;

-- ---------- Kode affiliate & perujuk ----------
alter table public.profiles add column affiliate_code text unique check (affiliate_code ~ '^[A-Z0-9]{4,16}$');
alter table public.profiles add column referred_by uuid references public.profiles (id) on delete set null;
alter table public.profiles add constraint profiles_no_self_referral check (referred_by is null or referred_by <> id);
create index profiles_referred_by_idx on public.profiles (referred_by);

-- Kode 7 karakter tanpa huruf/angka yang mirip (0/O, 1/I/L).
create or replace function public.gen_affiliate_code()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_chars constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_code  text;
begin
  loop
    v_code := '';
    for i in 1..7 loop
      v_code := v_code || substr(v_chars, 1 + floor(random() * length(v_chars))::int, 1);
    end loop;
    exit when not exists (select 1 from public.profiles where affiliate_code = v_code);
  end loop;
  return v_code;
end;
$$;
revoke execute on function public.gen_affiliate_code() from public, anon, authenticated;

update public.profiles set affiliate_code = public.gen_affiliate_code() where affiliate_code is null;
alter table public.profiles alter column affiliate_code set not null;

-- Profil baru: kode affiliate + perujuk dari metadata pendaftaran email ("ref").
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ref uuid;
begin
  select id into v_ref
  from public.profiles
  where affiliate_code = upper(trim(coalesce(new.raw_user_meta_data ->> 'ref', '')));

  insert into public.profiles (id, full_name, avatar_url, affiliate_code, referred_by)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)),
    coalesce(new.raw_user_meta_data ->> 'avatar_url', new.raw_user_meta_data ->> 'picture'),
    public.gen_affiliate_code(),
    v_ref
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

-- Pendaftaran lewat Google tidak membawa metadata: dipanggil dari /auth/callback dengan kode dari cookie.
-- Hanya untuk akun baru (≤ 1 hari), belum punya perujuk, dan belum pernah membeli.
create or replace function public.claim_referral(p_code text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_ref uuid;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;
  select id into v_ref from public.profiles where affiliate_code = upper(trim(coalesce(p_code, '')));
  if v_ref is null or v_ref = v_uid then
    return false;
  end if;
  update public.profiles p
  set referred_by = v_ref
  where p.id = v_uid
    and p.referred_by is null
    and p.created_at > now() - interval '1 day'
    and not exists (select 1 from public.orders o where o.user_id = v_uid and o.status = 'paid');
  return found;
end;
$$;
revoke execute on function public.claim_referral(text) from public, anon;
grant execute on function public.claim_referral(text) to authenticated;

-- ---------- Komisi & pencairan ----------
create table public.affiliate_commissions (
  id           uuid primary key default gen_random_uuid(),
  affiliate_id uuid not null references public.profiles (id) on delete cascade,
  order_id     uuid not null unique references public.orders (id) on delete cascade,
  buyer_id     uuid references public.profiles (id) on delete set null,
  order_amount int not null,
  rate         numeric(5,2) not null,
  amount       int not null check (amount >= 0),
  created_at   timestamptz not null default now()
);
create index affiliate_commissions_affiliate_idx on public.affiliate_commissions (affiliate_id, created_at desc);

create table public.affiliate_payouts (
  id             uuid primary key default gen_random_uuid(),
  affiliate_id   uuid not null references public.profiles (id) on delete cascade,
  amount         int not null check (amount > 0),
  status         text not null default 'pending' check (status in ('pending', 'paid', 'rejected')),
  bank_name      text,
  account_number text,
  account_name   text,
  admin_note     text,
  requested_at   timestamptz not null default now(),
  processed_at   timestamptz,
  processed_by   uuid references public.profiles (id) on delete set null
);
create index affiliate_payouts_affiliate_idx on public.affiliate_payouts (affiliate_id, requested_at desc);
create index affiliate_payouts_status_idx on public.affiliate_payouts (status, requested_at desc);
-- Paling banyak satu pengajuan menunggu per affiliator.
create unique index affiliate_payouts_one_pending on public.affiliate_payouts (affiliate_id) where status = 'pending';

alter table public.affiliate_commissions enable row level security;
alter table public.affiliate_payouts enable row level security;
create policy "affiliate_commissions: baca milik sendiri atau admin" on public.affiliate_commissions
  for select to authenticated using (affiliate_id = (select auth.uid()) or (select public.is_admin()));
create policy "affiliate_payouts: baca milik sendiri atau admin" on public.affiliate_payouts
  for select to authenticated using (affiliate_id = (select auth.uid()) or (select public.is_admin()));
-- Tulis hanya lewat RPC.
grant select on public.affiliate_commissions, public.affiliate_payouts to authenticated;
grant all on public.affiliate_commissions, public.affiliate_payouts to service_role;

-- Saldo = komisi − pencairan (menunggu + dibayar). Pengajuan ditolak mengembalikan saldo.
create or replace function public._affiliate_balance(p_user_id uuid)
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select (coalesce((select sum(amount) from public.affiliate_commissions where affiliate_id = p_user_id), 0)
        - coalesce((select sum(amount) from public.affiliate_payouts
                    where affiliate_id = p_user_id and status in ('pending', 'paid')), 0))::int;
$$;
revoke execute on function public._affiliate_balance(uuid) from public, anon, authenticated;

-- ---------- fulfill_order: + komisi affiliate untuk pembelian bundel ----------
create or replace function public.fulfill_order(p_order_id uuid, p_amount int)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
  v_ref   uuid;
  v_rate  numeric;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'ORDER_NOT_FOUND';
  end if;
  if v_order.status = 'paid' then
    return;
  end if;
  if v_order.amount <> p_amount then
    raise exception 'AMOUNT_MISMATCH';
  end if;
  update public.orders set status = 'paid', paid_at = now() where id = p_order_id;
  insert into public.package_access (user_id, package_id, granted_by, granted_at, expires_at)
  select v_order.user_id, x.package_id, null, now(), null
  from (
    select v_order.package_id as package_id where v_order.package_id is not null
    union
    select bp.package_id from public.bundle_packages bp where bp.bundle_id = v_order.bundle_id
  ) x
  on conflict (user_id, package_id) do update
    set granted_by = null, granted_at = excluded.granted_at, expires_at = null;

  if v_order.bundle_id is not null then
    select referred_by into v_ref from public.profiles where id = v_order.user_id;
    select affiliate_rate into v_rate from public.app_settings where id;
    if v_ref is not null and coalesce(v_rate, 0) > 0 then
      insert into public.affiliate_commissions (affiliate_id, order_id, buyer_id, order_amount, rate, amount)
      values (v_ref, v_order.id, v_order.user_id, v_order.amount, v_rate, round(v_order.amount * v_rate / 100)::int)
      on conflict (order_id) do nothing;
    end if;
  end if;
end;
$$;
revoke execute on function public.fulfill_order(uuid, int) from public, anon, authenticated;
grant execute on function public.fulfill_order(uuid, int) to service_role;

-- ---------- Peserta ----------
create or replace function public.affiliate_summary()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;
  return (
    select jsonb_build_object(
      'code', p.affiliate_code,
      'rate', s.affiliate_rate,
      'min_payout', s.affiliate_min_payout,
      'referrals', (select count(*) from public.profiles r where r.referred_by = v_uid),
      'buyers', (select count(*) from public.affiliate_commissions c where c.affiliate_id = v_uid),
      'commission_total', (select coalesce(sum(amount), 0) from public.affiliate_commissions c where c.affiliate_id = v_uid),
      'paid_total', (select coalesce(sum(amount), 0) from public.affiliate_payouts x where x.affiliate_id = v_uid and x.status = 'paid'),
      'pending_total', (select coalesce(sum(amount), 0) from public.affiliate_payouts x where x.affiliate_id = v_uid and x.status = 'pending'),
      'balance', public._affiliate_balance(v_uid)
    )
    from public.profiles p, public.app_settings s
    where p.id = v_uid and s.id
  );
end;
$$;
revoke execute on function public.affiliate_summary() from public, anon;
grant execute on function public.affiliate_summary() to authenticated;

create or replace function public.request_payout(
  p_amount int, p_bank_name text, p_account_number text, p_account_name text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := (select auth.uid());
  v_min  int;
  v_bank text := nullif(trim(coalesce(p_bank_name, '')), '');
  v_no   text := nullif(trim(coalesce(p_account_number, '')), '');
  v_name text := nullif(trim(coalesce(p_account_name, '')), '');
  v_id   uuid;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;
  if v_bank is null or v_no is null or v_name is null
     or length(v_bank) > 60 or length(v_no) > 40 or length(v_name) > 100 then
    raise exception 'INVALID_PAYOUT_DATA';
  end if;
  -- Kunci profil agar dua pengajuan bersamaan tidak melewati saldo.
  perform 1 from public.profiles where id = v_uid for update;
  if exists (select 1 from public.affiliate_payouts where affiliate_id = v_uid and status = 'pending') then
    raise exception 'PAYOUT_PENDING';
  end if;
  select affiliate_min_payout into v_min from public.app_settings where id;
  if p_amount is null or p_amount < greatest(coalesce(v_min, 0), 1) then
    raise exception 'PAYOUT_MIN';
  end if;
  if p_amount > public._affiliate_balance(v_uid) then
    raise exception 'PAYOUT_BALANCE';
  end if;
  insert into public.affiliate_payouts (affiliate_id, amount, bank_name, account_number, account_name)
  values (v_uid, p_amount, v_bank, v_no, v_name)
  returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.request_payout(int, text, text, text) from public, anon;
grant execute on function public.request_payout(int, text, text, text) to authenticated;

-- ---------- Admin ----------
create or replace function public.admin_save_affiliate_settings(p_rate numeric, p_min_payout int)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  if p_rate is null or p_rate < 0 or p_rate > 100 or p_min_payout is null or p_min_payout < 0 then
    raise exception 'INVALID_AFFILIATE_SETTINGS';
  end if;
  update public.app_settings set affiliate_rate = p_rate, affiliate_min_payout = p_min_payout where id;
end;
$$;

create or replace function public.admin_list_affiliates(p_search text default null, p_limit int default 30, p_offset int default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_q     text := nullif(trim(coalesce(p_search, '')), '');
  v_limit int := greatest(1, least(coalesce(p_limit, 30), 100));
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  return (
    with stats as (
      select p.id, p.full_name, p.affiliate_code as code, u.email,
             (select count(*) from public.profiles r where r.referred_by = p.id) as referrals,
             (select count(*) from public.affiliate_commissions c where c.affiliate_id = p.id) as buyers,
             (select coalesce(sum(amount), 0) from public.affiliate_commissions c where c.affiliate_id = p.id) as commission_total,
             (select coalesce(sum(amount), 0) from public.affiliate_payouts x where x.affiliate_id = p.id and x.status = 'paid') as paid_total,
             (select coalesce(sum(amount), 0) from public.affiliate_payouts x where x.affiliate_id = p.id and x.status = 'pending') as pending_total
      from public.profiles p
      join auth.users u on u.id = p.id
      where v_q is null
         or u.email ilike '%' || v_q || '%'
         or p.full_name ilike '%' || v_q || '%'
         or p.affiliate_code = upper(v_q)
    ),
    matched as (
      select s.*, (s.commission_total - s.paid_total - s.pending_total) as balance
      from stats s
      where s.referrals > 0 or s.commission_total > 0 or v_q is not null
    )
    select jsonb_build_object(
      'total', (select count(*) from matched),
      'commission_total', (select coalesce(sum(amount), 0) from public.affiliate_commissions),
      'paid_total', (select coalesce(sum(amount), 0) from public.affiliate_payouts where status = 'paid'),
      'pending_total', (select coalesce(sum(amount), 0) from public.affiliate_payouts where status = 'pending'),
      'affiliates', coalesce((
        select jsonb_agg(to_jsonb(m) order by m.commission_total desc, m.referrals desc)
        from (
          select * from matched
          order by commission_total desc, referrals desc, id
          limit v_limit offset greatest(coalesce(p_offset, 0), 0)
        ) m
      ), '[]'::jsonb)
    )
  );
end;
$$;

create or replace function public.admin_list_payouts(p_status text default null, p_limit int default 30, p_offset int default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_limit int := greatest(1, least(coalesce(p_limit, 30), 100));
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  return (
    with matched as (
      select x.*, p.full_name, p.affiliate_code as code, u.email,
             public._affiliate_balance(x.affiliate_id) as balance
      from public.affiliate_payouts x
      join public.profiles p on p.id = x.affiliate_id
      join auth.users u on u.id = x.affiliate_id
      where p_status is null or x.status = p_status
    )
    select jsonb_build_object(
      'total', (select count(*) from matched),
      'payouts', coalesce((
        select jsonb_agg(to_jsonb(m) order by m.requested_at desc)
        from (select * from matched order by requested_at desc limit v_limit offset greatest(coalesce(p_offset, 0), 0)) m
      ), '[]'::jsonb)
    )
  );
end;
$$;

-- Tandai pengajuan sudah ditransfer (paid) atau ditolak (rejected, saldo kembali).
create or replace function public.admin_process_payout(p_payout_id uuid, p_status text, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  if p_status not in ('paid', 'rejected') then
    raise exception 'INVALID_PAYOUT_DATA';
  end if;
  update public.affiliate_payouts
  set status = p_status,
      admin_note = nullif(trim(coalesce(p_note, '')), ''),
      processed_at = now(),
      processed_by = (select auth.uid())
  where id = p_payout_id and status = 'pending';
  if not found then
    raise exception 'PAYOUT_NOT_PENDING';
  end if;
end;
$$;

-- Catat pencairan yang sudah ditransfer admin tanpa pengajuan dari affiliator.
create or replace function public.admin_record_payout(p_affiliate_id uuid, p_amount int, p_note text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  perform 1 from public.profiles where id = p_affiliate_id for update;
  if not found then
    raise exception 'USER_NOT_FOUND';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'INVALID_PAYOUT_DATA';
  end if;
  if p_amount > public._affiliate_balance(p_affiliate_id) then
    raise exception 'PAYOUT_BALANCE';
  end if;
  insert into public.affiliate_payouts (affiliate_id, amount, status, admin_note, processed_at, processed_by)
  values (p_affiliate_id, p_amount, 'paid', nullif(trim(coalesce(p_note, '')), ''), now(), (select auth.uid()))
  returning id into v_id;
  return v_id;
end;
$$;

revoke execute on function public.admin_save_affiliate_settings(numeric, int) from public, anon;
grant execute on function public.admin_save_affiliate_settings(numeric, int) to authenticated;
revoke execute on function public.admin_list_affiliates(text, int, int) from public, anon;
grant execute on function public.admin_list_affiliates(text, int, int) to authenticated;
revoke execute on function public.admin_list_payouts(text, int, int) from public, anon;
grant execute on function public.admin_list_payouts(text, int, int) to authenticated;
revoke execute on function public.admin_process_payout(uuid, text, text) from public, anon;
grant execute on function public.admin_process_payout(uuid, text, text) to authenticated;
revoke execute on function public.admin_record_payout(uuid, int, text) from public, anon;
grant execute on function public.admin_record_payout(uuid, int, text) to authenticated;
