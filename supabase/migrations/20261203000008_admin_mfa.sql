-- Admin wajib verifikasi dua langkah (TOTP): hak admin hanya berlaku untuk sesi aal2.
-- Sesi aal1 (baru password/Google) diperlakukan sebagai peserta biasa oleh RLS dan RPC admin.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2'
     and exists (
       select 1 from public.profiles
       where id = (select auth.uid()) and role = 'admin'
     );
$$;
