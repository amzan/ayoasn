-- =============================================================================
-- AyoASN — Komisi affiliate seumur hidup
-- Setiap transaksi lunas dari akun rujukan memberi komisi ke perujuknya, sampai kapan pun: paket satuan
-- maupun bundel (sebelumnya hanya bundel). Berlaku untuk order yang dilunasi setelah migrasi ini.
-- "buyers" kini jumlah orang, "transactions" jumlah transaksi berkomisi.
-- Hak akses fungsi tidak berubah (create or replace mempertahankannya).
-- =============================================================================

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

  -- Komisi untuk setiap order lunas (satuan maupun bundel), tanpa batas waktu atau jumlah transaksi.
  select referred_by into v_ref from public.profiles where id = v_order.user_id;
  select affiliate_rate into v_rate from public.app_settings where id;
  if v_ref is not null and coalesce(v_rate, 0) > 0 then
    insert into public.affiliate_commissions (affiliate_id, order_id, buyer_id, order_amount, rate, amount)
    values (v_ref, v_order.id, v_order.user_id, v_order.amount, v_rate, round(v_order.amount * v_rate / 100)::int)
    on conflict (order_id) do nothing;
  end if;
end;
$$;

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
      'buyers', (select count(distinct c.buyer_id) from public.affiliate_commissions c where c.affiliate_id = v_uid),
      'transactions', (select count(*) from public.affiliate_commissions c where c.affiliate_id = v_uid),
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
             (select count(distinct c.buyer_id) from public.affiliate_commissions c where c.affiliate_id = p.id) as buyers,
             (select count(*) from public.affiliate_commissions c where c.affiliate_id = p.id) as transactions,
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
