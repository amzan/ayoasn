-- Pencairan affiliate hanya lewat pengajuan affiliator (request_payout → admin_process_payout).
-- Pencatatan pencairan manual oleh admin tanpa pengajuan dihapus.
drop function if exists public.admin_record_payout(uuid, int, text);
