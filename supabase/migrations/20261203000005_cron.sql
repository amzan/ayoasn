-- =============================================================================
-- AyoASN — Jadwal finalisasi percobaan yang kedaluwarsa (cadangan auto-submit).
-- Aplikasi juga memfinalisasi secara "lazy" saat percobaan dibuka, jadi bila
-- pg_cron tidak tersedia, migrasi ini dilewati tanpa error.
-- =============================================================================
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    if exists (select 1 from cron.job where jobname = 'ayoasn-finalize-expired') then
      perform cron.unschedule('ayoasn-finalize-expired');
    end if;
    perform cron.schedule('ayoasn-finalize-expired', '* * * * *', 'select public.finalize_expired_attempts()');
  else
    raise notice 'pg_cron tidak tersedia — finalisasi otomatis hanya berjalan secara lazy.';
  end if;
end;
$$;
