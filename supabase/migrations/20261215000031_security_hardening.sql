-- Pengerasan keamanan: hak yang tidak pernah dipakai aplikasi dicabut.

-- Project Supabase memberi TRUNCATE/REFERENCES/TRIGGER/MAINTAIN otomatis ke anon & authenticated.
-- TRUNCATE tidak disaring RLS, jadi satu celah saja cukup untuk mengosongkan tabel.
revoke truncate, references, trigger, maintain on all tables in schema public from anon, authenticated;
alter default privileges in schema public
  revoke truncate, references, trigger, maintain on tables from anon, authenticated;

-- Fungsi internal: hanya dipanggil trigger / fungsi security definer lain.
revoke execute on function public._packages_set_is_event() from public, anon, authenticated;
revoke execute on function public._grace_period() from public, anon, authenticated;
alter function public._grace_period() set search_path = '';

-- Sisa alur QRIS statis: peserta tidak boleh lagi menandai order "sudah dibayar" sendiri
-- (bisa dipakai mengelabui admin agar menyetujui order yang belum lunas).
revoke execute on function public.confirm_payment(uuid) from public, anon, authenticated;
