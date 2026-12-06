-- =============================================================================
-- AyoASN — Rekening pencairan affiliate
-- Affiliator menyimpan rekening bank / nomor HP e-wallet di halaman affiliate. Data ini PRIVAT:
-- hanya pemiliknya yang bisa membaca (admin pun tidak). Saat mengajukan pencairan, rekening disalin
-- ke baris affiliate_payouts — hanya salinan itu yang terlihat admin untuk ditransfer manual.
-- =============================================================================

create table public.affiliate_payout_accounts (
  user_id        uuid primary key references public.profiles (id) on delete cascade,
  method         text not null check (method in ('bank', 'ewallet')),
  provider       text not null check (length(provider) between 2 and 60),
  account_number text not null check (account_number ~ '^[0-9]{5,20}$'),
  account_name   text not null check (length(account_name) between 2 and 100),
  updated_at     timestamptz not null default now()
);
create trigger affiliate_payout_accounts_updated_at before update on public.affiliate_payout_accounts
  for each row execute function public.set_updated_at();

alter table public.affiliate_payout_accounts enable row level security;
-- Sengaja tanpa pengecualian admin.
create policy "affiliate_payout_accounts: baca milik sendiri" on public.affiliate_payout_accounts
  for select to authenticated using (user_id = (select auth.uid()));
grant select on public.affiliate_payout_accounts to authenticated;
grant all on public.affiliate_payout_accounts to service_role;

alter table public.affiliate_payouts add column method text check (method in ('bank', 'ewallet'));

-- Simpan / ubah rekening milik sendiri. Nomor HP e-wallet dinormalkan ke 08xxxxxxxx.
create or replace function public.save_payout_account(
  p_method text, p_provider text, p_account_number text, p_account_name text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid      uuid := (select auth.uid());
  v_provider text := trim(coalesce(p_provider, ''));
  v_name     text := trim(coalesce(p_account_name, ''));
  v_number   text := regexp_replace(coalesce(p_account_number, ''), '[^0-9]', '', 'g');
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;
  if p_method = 'ewallet' and v_number like '62%' then
    v_number := '0' || substr(v_number, 3);
  end if;
  if p_method not in ('bank', 'ewallet')
     or length(v_provider) not between 2 and 60
     or length(v_name) not between 2 and 100
     or (p_method = 'bank' and v_number !~ '^[0-9]{5,20}$')
     or (p_method = 'ewallet' and v_number !~ '^08[0-9]{7,12}$') then
    raise exception 'INVALID_PAYOUT_ACCOUNT';
  end if;
  insert into public.affiliate_payout_accounts (user_id, method, provider, account_number, account_name)
  values (v_uid, p_method, v_provider, v_number, v_name)
  on conflict (user_id) do update
    set method = excluded.method, provider = excluded.provider,
        account_number = excluded.account_number, account_name = excluded.account_name;
end;
$$;
revoke execute on function public.save_payout_account(text, text, text, text) from public, anon;
grant execute on function public.save_payout_account(text, text, text, text) to authenticated;

-- Pengajuan pencairan kini memakai rekening tersimpan (disalin ke pengajuan).
drop function public.request_payout(int, text, text, text);
create or replace function public.request_payout(p_amount int)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_acc public.affiliate_payout_accounts;
  v_min int;
  v_id  uuid;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;
  -- Kunci profil agar dua pengajuan bersamaan tidak melewati saldo.
  perform 1 from public.profiles where id = v_uid for update;
  select * into v_acc from public.affiliate_payout_accounts where user_id = v_uid;
  if not found then
    raise exception 'PAYOUT_ACCOUNT_REQUIRED';
  end if;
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
  insert into public.affiliate_payouts (affiliate_id, amount, method, bank_name, account_number, account_name)
  values (v_uid, p_amount, v_acc.method, v_acc.provider, v_acc.account_number, v_acc.account_name)
  returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.request_payout(int) from public, anon;
grant execute on function public.request_payout(int) to authenticated;
