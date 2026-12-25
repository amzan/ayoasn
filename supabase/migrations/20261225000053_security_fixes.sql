-- =============================================================================
-- AyoASN — Perbaikan keamanan:
--   1. Time Rush lewat RPC: wajib login, soal hanya dari paket yang boleh diakses peserta,
--      dinilai di database terhadap sesi yang tercatat (tidak lagi jadi "oracle" kunci jawaban
--      untuk sembarang id opsi), dan dibatasi jumlah sesinya.
--   2. Voucher privat: hanya voucher is_public yang bisa dibaca peserta; kode privat tetap
--      bisa dipakai lewat apply_order_voucher (security definer) tapi tidak bisa didaftar.
--   3. _flash_sale_discount tidak bisa dipanggil langsung oleh anon/authenticated.
-- =============================================================================

-- ---------- 1. Time Rush ----------
create table if not exists public.time_rush_sessions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles (id) on delete cascade,
  subtest      public.subtest not null,
  question_ids uuid[] not null,
  created_at   timestamptz not null default now(),
  evaluated_at timestamptz
);
create index if not exists time_rush_sessions_user_idx on public.time_rush_sessions (user_id, created_at desc);

alter table public.time_rush_sessions enable row level security;
-- Tanpa policy & tanpa grant: hanya bisa disentuh lewat RPC di bawah.
revoke all on public.time_rush_sessions from anon, authenticated;
grant all on public.time_rush_sessions to service_role;

/** Jumlah soal per subtes (sama dengan lib/time-rush.ts). */
create or replace function public._time_rush_count(p_subtest public.subtest)
returns int
language sql
immutable
set search_path = ''
as $$
  select case p_subtest when 'TIU' then 16 when 'TWK' then 13 when 'TKP' then 45 end;
$$;
revoke execute on function public._time_rush_count(public.subtest) from public, anon, authenticated;

create or replace function public.start_time_rush(p_subtest text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid     uuid := (select auth.uid());
  v_subtest public.subtest;
  v_ids     uuid[];
  v_id      uuid;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;
  if upper(coalesce(p_subtest, '')) not in ('TIU', 'TWK', 'TKP') then
    raise exception 'INVALID_SUBTEST';
  end if;
  v_subtest := upper(p_subtest)::public.subtest;

  -- Batasi pengambilan soal massal: maks. 30 sesi per jam per peserta.
  if not public.is_admin() and (
    select count(*) from public.time_rush_sessions
    where user_id = v_uid and created_at > now() - interval '1 hour'
  ) >= 30 then
    raise exception 'TIME_RUSH_LIMIT';
  end if;
  delete from public.time_rush_sessions where user_id = v_uid and created_at < now() - interval '1 day';

  -- Hanya soal aktif dari paket yang boleh diakses peserta (paket gratis terbit / premium yang dibeli).
  select array_agg(x.id) into v_ids
  from (
    select q.id
    from public.questions q
    where q.subtest = v_subtest
      and q.is_active
      and (select count(*) from public.question_options o where o.question_id = q.id) >= 2
      and exists (
        select 1 from public.package_questions pq
        where pq.question_id = q.id and public.can_access_package(pq.package_id)
      )
    order by random()
    limit public._time_rush_count(v_subtest)
  ) x;

  if coalesce(array_length(v_ids, 1), 0) = 0 then
    raise exception 'TIME_RUSH_EMPTY';
  end if;

  insert into public.time_rush_sessions (user_id, subtest, question_ids)
  values (v_uid, v_subtest, v_ids)
  returning id into v_id;

  return jsonb_build_object(
    'session_id', v_id,
    'questions', (
      select jsonb_agg(jsonb_build_object(
               'id', q.id,
               'body', q.body,
               'image_url', q.image_url,
               'options', (
                 select jsonb_agg(jsonb_build_object(
                          'id', o.id, 'label', o.label, 'body', o.body, 'image_url', o.image_url
                        ) order by o.label)
                 from public.question_options o where o.question_id = q.id
               )
             ) order by e.ord)
      from unnest(v_ids) with ordinality as e(qid, ord)
      join public.questions q on q.id = e.qid
    )
  );
end;
$$;
revoke execute on function public.start_time_rush(text) from public, anon;
grant execute on function public.start_time_rush(text) to authenticated;

/**
 * Nilai satu sesi Time Rush (sekali saja). p_answers: [{question_id, option_id}].
 * Mengembalikan {perfect: {question_id: boolean}} hanya untuk soal di sesi itu.
 */
create or replace function public.evaluate_time_rush(p_session_id uuid, p_answers jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  s     public.time_rush_sessions%rowtype;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;
  if p_answers is null or jsonb_typeof(p_answers) <> 'array' or jsonb_array_length(p_answers) > 100 then
    raise exception 'INVALID_ANSWERS';
  end if;

  select * into s from public.time_rush_sessions
  where id = p_session_id and user_id = v_uid
  for update;
  if not found then
    raise exception 'TIME_RUSH_NOT_FOUND';
  end if;
  if s.evaluated_at is not null then
    raise exception 'TIME_RUSH_DONE';
  end if;
  -- 54,5 detik per soal + kelonggaran 2 menit untuk jaringan.
  if now() > s.created_at + make_interval(secs => array_length(s.question_ids, 1) * 54.5 + 120) then
    raise exception 'TIME_RUSH_EXPIRED';
  end if;

  update public.time_rush_sessions set evaluated_at = now() where id = s.id;

  return jsonb_build_object('perfect', coalesce((
    select jsonb_object_agg(q.qid::text, coalesce(
             case when s.subtest = 'TKP' then o.weight = 5 else o.is_correct end, false))
    from unnest(s.question_ids) as q(qid)
    left join lateral (
      select (a ->> 'option_id') as option_id
      from jsonb_array_elements(p_answers) a
      where a ->> 'question_id' = q.qid::text
      limit 1
    ) ans on true
    left join public.question_options o
      on o.question_id = q.qid and o.id::text = ans.option_id
  ), '{}'::jsonb));
end;
$$;
revoke execute on function public.evaluate_time_rush(uuid, jsonb) from public, anon;
grant execute on function public.evaluate_time_rush(uuid, jsonb) to authenticated;

-- ---------- 2. Voucher privat ----------
alter table public.vouchers add column if not exists is_public boolean not null default true;

drop policy if exists "vouchers: baca aktif atau admin" on public.vouchers;
create policy "vouchers: baca publik aktif atau admin" on public.vouchers
  for select to authenticated
  using (
    (select public.is_admin())
    or (is_public = true and is_active = true and (starts_at is null or now() >= starts_at) and now() < ends_at)
  );

drop function if exists public.admin_save_voucher(uuid, text, text, text, int, timestamptz, timestamptz, boolean);
create or replace function public.admin_save_voucher(
  p_id             uuid,
  p_code           text,
  p_description    text,
  p_discount_type  text,
  p_discount_value int,
  p_starts_at      timestamptz,
  p_ends_at        timestamptz,
  p_is_active      boolean,
  p_is_public      boolean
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
    insert into public.vouchers (code, description, discount_type, discount_value, starts_at, ends_at, is_active, is_public)
    values (v_code, v_desc, p_discount_type, p_discount_value, p_starts_at, p_ends_at,
            coalesce(p_is_active, true), coalesce(p_is_public, true))
    returning id into v_id;
  else
    update public.vouchers set
      code = v_code,
      description = v_desc,
      discount_type = p_discount_type,
      discount_value = p_discount_value,
      starts_at = p_starts_at,
      ends_at = p_ends_at,
      is_active = coalesce(p_is_active, true),
      is_public = coalesce(p_is_public, true)
    where id = p_id
    returning id into v_id;
    if not found then
      raise exception 'INVALID_VOUCHER_DATA';
    end if;
  end if;
  return v_id;
end;
$$;
revoke execute on function public.admin_save_voucher(uuid, text, text, text, int, timestamptz, timestamptz, boolean, boolean) from public, anon;
grant execute on function public.admin_save_voucher(uuid, text, text, text, int, timestamptz, timestamptz, boolean, boolean) to authenticated;

-- ---------- 3. Fungsi internal flash sale ----------
revoke execute on function public._flash_sale_discount() from public, anon, authenticated;

-- Fungsi trigger tingkat kesulitan: hanya dipanggil trigger.
revoke execute on function public._trg_questions_difficulty() from public, anon, authenticated;
revoke execute on function public._trg_package_questions_difficulty() from public, anon, authenticated;

-- admin_delete_question: cek admin eksplisit (sebelumnya hanya diwarisi dari admin_delete_questions).
create or replace function public.admin_delete_question(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_res jsonb;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  v_res := public.admin_delete_questions(array[p_id]);
  if coalesce((v_res ->> 'deleted')::int, 0) = 0 then
    raise exception 'QUESTION_NOT_FOUND';
  end if;
end;
$$;
