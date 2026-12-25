-- =============================================================================
-- AyoASN — Voucher dari game (game.vouchers) bisa dipakai di halaman pembayaran.
--   Voucher ber-user_id: hanya untuk pemiliknya, sekali pakai, butuh akun Google,
--   dan tidak digabung dengan diskon acara / Flash Sale. Voucher biasa (user_id null) tidak berubah.
-- =============================================================================

alter table public.vouchers
  add column if not exists user_id         uuid references auth.users (id) on delete cascade,
  add column if not exists max_discount    int check (max_discount >= 0),
  add column if not exists min_transaction int check (min_transaction >= 0);
create index if not exists vouchers_user_idx on public.vouchers (user_id) where user_id is not null;
create index if not exists orders_voucher_idx on public.orders (voucher_id) where voucher_id is not null;

drop policy if exists "vouchers: baca publik aktif atau admin" on public.vouchers;
create policy "vouchers: baca publik aktif, milik sendiri, atau admin" on public.vouchers
  for select to authenticated
  using (
    (select public.is_admin())
    or user_id = (select auth.uid())
    or (user_id is null and is_public = true and is_active = true
        and (starts_at is null or now() >= starts_at) and now() < ends_at)
  );

-- ---------- Voucher terbit di game → salin dengan id yang sama ----------
create or replace function public._trg_game_voucher_issued()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.vouchers (id, code, description, discount_type, discount_value, starts_at, ends_at,
                               is_public, user_id, max_discount, min_transaction)
  values (new.id, new.code, 'Voucher dari Meowi Quest', 'percent', least(new.discount_percent, 90), new.issued_at,
          new.expires_at, false, new.user_id, new.max_discount, new.min_transaction)
  on conflict do nothing; -- kode bentrok dengan voucher admin tidak boleh menggagalkan akhir permainan
  return null;
end;
$$;
revoke execute on function public._trg_game_voucher_issued() from public, anon, authenticated;

create trigger game_voucher_issued after insert on game.vouchers
  for each row execute function public._trg_game_voucher_issued();

-- ---------- Order lunas (Mayar, webhook, atau disetujui admin) → voucher terpakai ----------
create or replace function public._trg_order_voucher_used()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.vouchers set is_active = false where id = new.voucher_id and user_id is not null;
  update game.vouchers set used_at = coalesce(used_at, now()) where id = new.voucher_id;
  return null;
end;
$$;
revoke execute on function public._trg_order_voucher_used() from public, anon, authenticated;

create trigger order_voucher_used after update of status on public.orders
  for each row when (new.status = 'paid' and old.status <> 'paid' and new.voucher_id is not null)
  execute function public._trg_order_voucher_used();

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
  -- Tautan bayar dengan nominal lama masih ada: server harus menutupnya dulu (closeMayarPayment).
  if v_order.mayar_id is not null then
    raise exception 'PAYMENT_LINK_OPEN';
  end if;

  -- for update: dua order yang memasang voucher sekali pakai bersamaan harus bergantian.
  select * into v_voucher
  from public.vouchers
  where code = v_code
    and is_active = true
    and (user_id is null or user_id = v_uid)
    and (starts_at is null or now() >= starts_at)
    and now() < ends_at
  for update;
  if not found then
    raise exception 'VOUCHER_INVALID';
  end if;

  v_base := v_order.amount + coalesce(v_order.voucher_discount_amount, 0);
  v_other_cut := greatest(0, coalesce(v_order.discount_amount, 0) - coalesce(v_order.voucher_discount_amount, 0));

  if v_voucher.user_id is not null then
    if not exists (select 1 from auth.identities where user_id = v_uid and provider = 'google') then
      raise exception 'VOUCHER_NEEDS_GOOGLE';
    end if;
    if v_other_cut > 0 then
      raise exception 'VOUCHER_NOT_COMBINABLE';
    end if;
    -- Order ditolak yang tautan bayarnya masih ada tetap bisa lunas, jadi tetap dihitung.
    if exists (
      select 1 from public.orders
      where voucher_id = v_voucher.id and id <> v_order.id and (status <> 'rejected' or mayar_id is not null)
    ) then
      raise exception 'VOUCHER_IN_USE';
    end if;
  end if;
  if v_base < v_voucher.min_transaction then
    raise exception 'VOUCHER_MIN_TRANSACTION';
  end if;

  if v_voucher.discount_type = 'percent' then
    v_vcut := (v_base * v_voucher.discount_value + 50) / 100;
  else
    v_vcut := v_voucher.discount_value;
  end if;
  v_vcut := least(v_vcut, v_voucher.max_discount); -- least mengabaikan null

  v_new_amount := greatest(1000, v_base - v_vcut);
  v_vcut := v_base - v_new_amount;

  update public.orders
  set
    amount = v_new_amount,
    discount_amount = v_other_cut + v_vcut,
    voucher_id = v_voucher.id,
    voucher_code = v_voucher.code,
    voucher_discount_amount = v_vcut
  where id = v_order.id;

  return jsonb_build_object(
    'amount', v_new_amount,
    'voucher_code', v_voucher.code,
    'voucher_discount_amount', v_vcut
  );
end;
$$;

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
  if v_order.mayar_id is not null then
    raise exception 'PAYMENT_LINK_OPEN';
  end if;

  if coalesce(v_order.voucher_discount_amount, 0) > 0 or v_order.voucher_id is not null then
    update public.orders
    set
      amount = v_order.amount + coalesce(v_order.voucher_discount_amount, 0),
      discount_amount = greatest(0, coalesce(v_order.discount_amount, 0) - coalesce(v_order.voucher_discount_amount, 0)),
      voucher_id = null,
      voucher_code = null,
      voucher_discount_amount = 0
    where id = v_order.id;
  end if;
end;
$$;
