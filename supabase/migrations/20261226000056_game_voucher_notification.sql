-- =============================================================================
-- AyoASN — Notifikasi untuk pemain saat voucher dari Meowi Quest terbit.
-- =============================================================================

create or replace function public._notify_game_voucher(p_voucher_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.notifications (user_id, title, body, href)
  select v.user_id,
         format('Selamat! Kamu dapat voucher diskon %s%% dari Meowi Quest', v.discount_value),
         format('Kode %s berlaku sampai %s WIB. Pilih paket, lalu voucher ini muncul otomatis di halaman bayar. Kamu bebas memakainya atau tidak.',
                v.code, to_char(v.ends_at at time zone 'Asia/Jakarta', 'DD/MM/YYYY HH24.MI')),
         '/dashboard'
  from public.vouchers v
  where v.id = p_voucher_id;
$$;
revoke execute on function public._notify_game_voucher(uuid) from public, anon, authenticated;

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
  if found then
    perform public._notify_game_voucher(new.id);
  end if;
  return null;
end;
$$;

-- Voucher yang sudah terbit dan masih bisa dipakai. Aman dijalankan ulang.
select public._notify_game_voucher(v.id)
from public.vouchers v
join game.vouchers g on g.id = v.id
where v.is_active and v.ends_at > now()
  and not exists (
    select 1 from public.notifications n
    where n.user_id = v.user_id and position(v.code in n.body) > 0
  );
