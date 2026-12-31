-- =============================================================================
-- AyoASN — Hapus semua soal dari satu paket atau dari semua paket sekaligus bank soal.
--
--  * Satu transaksi: semua berhasil atau tidak ada yang berubah.
--  * p_package_id terisi: soal dilepas dari paket itu. Soal yang masih dipakai paket lain tetap ada.
--  * p_package_id null  : seluruh bank soal, termasuk soal yang tidak ada di paket mana pun.
--  * Soal yang pernah dikerjakan peserta tidak dihapus permanen, melainkan dinonaktifkan dan
--    dilepas dari paket, supaya nilai, jawaban, dan pembahasan peserta tetap utuh
--    (aturan yang sama dengan admin_replace_question_bank).
--  * Penyimpanan hanya boleh saat mode Hold aktif, agar tidak ada peserta yang memulai ujian
--    di tengah proses atau membuka paket yang sedang kosong.
--  * p_expect: laporan pratinjau yang disetujui admin; bila kini berbeda → BANK_CHANGED.
-- =============================================================================
create or replace function public.admin_clear_questions(
  p_package_id uuid default null,
  p_commit     boolean default false,
  p_expect     jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
set statement_timeout = '120s'
as $$
declare
  v_target  uuid[];
  v_archive uuid[];
  v_delete  uuid[];
  v_shared  int;
  v_report  jsonb;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  if p_package_id is not null and not exists (select 1 from public.packages where id = p_package_id) then
    raise exception 'PACKAGE_NOT_FOUND';
  end if;

  if coalesce(p_commit, false) then
    -- Mode Hold ikut dikunci supaya tidak bisa dimatikan di tengah proses.
    perform 1 from public.app_settings where id = true and tryout_hold for share;
    if not found then
      raise exception 'HOLD_REQUIRED';
    end if;
    lock table public.package_questions, public.questions in share row exclusive mode;
  end if;

  select coalesce(array_agg(q.id), '{}') into v_target
  from public.questions q
  where case when p_package_id is null then true
        else exists (select 1 from public.package_questions pq where pq.package_id = p_package_id and pq.question_id = q.id)
         and not exists (select 1 from public.package_questions pq where pq.package_id <> p_package_id and pq.question_id = q.id)
        end;

  with taken as materialized (
    select distinct t.qid from public.attempts a cross join lateral unnest(a.question_order) as t(qid)
  )
  select coalesce(array_agg(q.id) filter (where t.qid is not null), '{}'),
         coalesce(array_agg(q.id) filter (where t.qid is null), '{}')
  into v_archive, v_delete
  from unnest(v_target) as q(id)
  left join taken t on t.qid = q.id;

  -- Yang sudah nonaktif dan tidak ada di paket mana pun tidak perlu disentuh atau dilaporkan lagi.
  select coalesce(array_agg(q.id), '{}') into v_archive
  from public.questions q
  where q.id = any (v_archive)
    and (q.is_active or exists (select 1 from public.package_questions pq where pq.question_id = q.id));

  select count(*) into v_shared
  from public.package_questions pq
  where pq.package_id = p_package_id
    and exists (select 1 from public.package_questions x where x.question_id = pq.question_id and x.package_id <> p_package_id);

  v_report := jsonb_build_object(
    'deleted', cardinality(v_delete),
    'archived', cardinality(v_archive),
    'shared', v_shared,
    'packages', (
      select count(distinct pq.package_id) from public.package_questions pq
      where p_package_id is null or pq.package_id = p_package_id
    )
  );
  if not coalesce(p_commit, false) then
    return v_report;
  end if;
  if p_expect is not null and v_report is distinct from p_expect then
    raise exception 'BANK_CHANGED';
  end if;

  delete from public.package_questions where p_package_id is null or package_id = p_package_id;
  update public.questions set is_active = false where id = any (v_archive) and is_active;
  delete from public.questions where id = any (v_delete);
  return v_report;
end;
$$;

revoke execute on function public.admin_clear_questions(uuid, boolean, jsonb) from public, anon;
grant execute on function public.admin_clear_questions(uuid, boolean, jsonb) to authenticated;
