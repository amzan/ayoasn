-- =============================================================================
-- AyoASN — Sistem kode Voucher diskon (persen / nominal) dengan durasi waktu.
-- Potongan voucher ditambahkan ke transaksi pada halaman pembayaran (/bayar/[id]).
-- =============================================================================

create table if not exists public.vouchers (
  id             uuid primary key default gen_random_uuid(),
  code           text not null unique check (code ~ '^[A-Z0-9_-]{3,32}$'),
  description    text not null default '',
  discount_type  text not null check (discount_type in ('percent', 'fixed')),
  discount_value int  not null check (discount_value > 0),
  starts_at      timestamptz,
  ends_at        timestamptz not null,
  is_active      boolean not null default true,
  created_at     timestamptz not null default now(),
  check (discount_type <> 'percent' or discount_value between 1 and 90),
  check (discount_type <> 'fixed' or discount_value >= 1000)
);

alter table public.vouchers enable row level security;

create policy "vouchers: baca aktif atau admin" on public.vouchers
  for select to authenticated
  using (
    (select public.is_admin())
    or (is_active = true and (starts_at is null or now() >= starts_at) and now() < ends_at)
  );

grant select on public.vouchers to authenticated;
grant all on public.vouchers to service_role;

alter table public.orders
  add column if not exists voucher_id uuid references public.vouchers (id) on delete set null,
  add column if not exists voucher_code text,
  add column if not exists voucher_discount_amount int not null default 0 check (voucher_discount_amount >= 0);

-- ---------- Peserta: terapkan kode voucher ke order pending ----------
create or replace function public.apply_order_voucher(p_order_id uuid, p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid        uuid := (select auth.uid());
  v_code       text := upper(trim(coalesce(p_code, '')));
  v_order      public.orders%rowtype;
  v_voucher    public.vouchers%rowtype;
  v_base       int;
  v_vcut       int;
  v_new_amount int;
  v_other_cut  int;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;
  if v_code = '' then
    raise exception 'VOUCHER_INVALID';
  end if;

  select * into v_order
  from public.orders
  where id = p_order_id and user_id = v_uid
  for update;
  if not found then
    raise exception 'ORDER_NOT_FOUND';
  end if;
  if v_order.status <> 'pending' then
    raise exception 'ORDER_NOT_PENDING';
  end if;

  select * into v_voucher
  from public.vouchers
  where code = v_code
    and is_active = true
    and (starts_at is null or now() >= starts_at)
    and now() < ends_at;
  if not found then
    raise exception 'VOUCHER_INVALID';
  end if;

  v_base := v_order.amount + coalesce(v_order.voucher_discount_amount, 0);
  v_other_cut := greatest(0, coalesce(v_order.discount_amount, 0) - coalesce(v_order.voucher_discount_amount, 0));

  if v_voucher.discount_type = 'percent' then
    v_vcut := (v_base * v_voucher.discount_value + 50) / 100;
  else
    v_vcut := v_voucher.discount_value;
  end if;

  v_new_amount := greatest(1000, v_base - v_vcut);
  v_vcut := v_base - v_new_amount;

  update public.orders
  set
    amount = v_new_amount,
    discount_amount = v_other_cut + v_vcut,
    voucher_id = v_voucher.id,
    voucher_code = v_voucher.code,
    voucher_discount_amount = v_vcut,
    mayar_id = null
  where id = v_order.id;

  return jsonb_build_object(
    'amount', v_new_amount,
    'voucher_code', v_voucher.code,
    'voucher_discount_amount', v_vcut
  );
end;
$$;

revoke execute on function public.apply_order_voucher(uuid, text) from public, anon;
grant execute on function public.apply_order_voucher(uuid, text) to authenticated;

-- ---------- Peserta: hapus voucher dari order pending ----------
create or replace function public.remove_order_voucher(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_order public.orders%rowtype;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  select * into v_order
  from public.orders
  where id = p_order_id and user_id = v_uid
  for update;
  if not found then
    raise exception 'ORDER_NOT_FOUND';
  end if;
  if v_order.status <> 'pending' then
    raise exception 'ORDER_NOT_PENDING';
  end if;

  if coalesce(v_order.voucher_discount_amount, 0) > 0 or v_order.voucher_id is not null then
    update public.orders
    set
      amount = v_order.amount + coalesce(v_order.voucher_discount_amount, 0),
      discount_amount = greatest(0, coalesce(v_order.discount_amount, 0) - coalesce(v_order.voucher_discount_amount, 0)),
      voucher_id = null,
      voucher_code = null,
      voucher_discount_amount = 0,
      mayar_id = null
    where id = v_order.id;
  end if;
end;
$$;

revoke execute on function public.remove_order_voucher(uuid) from public, anon;
grant execute on function public.remove_order_voucher(uuid) to authenticated;

-- ---------- Admin: buat / ubah voucher ----------
create or replace function public.admin_save_voucher(
  p_id             uuid,
  p_code           text,
  p_description    text,
  p_discount_type  text,
  p_discount_value int,
  p_starts_at      timestamptz,
  p_ends_at        timestamptz,
  p_is_active      boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text := upper(trim(coalesce(p_code, '')));
  v_desc text := trim(coalesce(p_description, ''));
  v_id   uuid;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  if v_code !~ '^[A-Z0-9_-]{3,32}$' then
    raise exception 'INVALID_VOUCHER_DATA' using detail = 'Kode voucher 3–32 karakter (huruf, angka, _ atau -).';
  end if;
  if coalesce(p_discount_type, '') not in ('percent', 'fixed') then
    raise exception 'INVALID_VOUCHER_DATA';
  end if;
  if p_discount_type = 'percent' and (p_discount_value is null or p_discount_value < 1 or p_discount_value > 90) then
    raise exception 'INVALID_VOUCHER_DATA' using detail = 'Persentase diskon harus 1–90%.';
  end if;
  if p_discount_type = 'fixed' and (p_discount_value is null or p_discount_value < 1000) then
    raise exception 'INVALID_VOUCHER_DATA' using detail = 'Nominal diskon minimal Rp1.000.';
  end if;
  if p_ends_at is null or (p_starts_at is not null and p_ends_at <= p_starts_at) then
    raise exception 'INVALID_VOUCHER_DATA' using detail = 'Batas waktu berakhir tidak valid.';
  end if;
  if exists (
    select 1 from public.vouchers
    where code = v_code and (p_id is null or id <> p_id)
  ) then
    raise exception 'VOUCHER_CODE_TAKEN';
  end if;

  if p_id is null then
    insert into public.vouchers (code, description, discount_type, discount_value, starts_at, ends_at, is_active)
    values (v_code, v_desc, p_discount_type, p_discount_value, p_starts_at, p_ends_at, coalesce(p_is_active, true))
    returning id into v_id;
  else
    update public.vouchers set
      code = v_code,
      description = v_desc,
      discount_type = p_discount_type,
      discount_value = p_discount_value,
      starts_at = p_starts_at,
      ends_at = p_ends_at,
      is_active = coalesce(p_is_active, true)
    where id = p_id
    returning id into v_id;
    if not found then
      raise exception 'INVALID_VOUCHER_DATA';
    end if;
  end if;
  return v_id;
end;
$$;

revoke execute on function public.admin_save_voucher(uuid, text, text, text, int, timestamptz, timestamptz, boolean) from public, anon;
grant execute on function public.admin_save_voucher(uuid, text, text, text, int, timestamptz, timestamptz, boolean) to authenticated;

-- ---------- Admin: hapus voucher ----------
create or replace function public.admin_delete_voucher(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  delete from public.vouchers where id = p_id;
end;
$$;

revoke execute on function public.admin_delete_voucher(uuid) from public, anon;
grant execute on function public.admin_delete_voucher(uuid) to authenticated;
