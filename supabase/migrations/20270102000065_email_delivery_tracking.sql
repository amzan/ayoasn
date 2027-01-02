-- =============================================================================
-- AyoASN — Pelacakan pengiriman email per penerima (sent count, failed, unsent).
-- * email_broadcast_deliveries: status 'sent' / 'failed' per email di tiap broadcast.
-- * email_broadcasts.audience: tambah opsi 'selected' untuk kirim ke email tercentang.
-- * admin_email_delivery_summary: daftar email yang sudah terkirim (beserta count)
--   dan daftar email yang gagal/belum terkirim (count = 0).
-- =============================================================================

alter table public.email_broadcasts
  drop constraint if exists email_broadcasts_audience_check,
  add constraint email_broadcasts_audience_check
    check (audience in ('all', 'paid', 'free', 'selected'));

create table public.email_broadcast_deliveries (
  id           uuid primary key default gen_random_uuid(),
  broadcast_id uuid not null references public.email_broadcasts (id) on delete cascade,
  user_id      uuid references auth.users (id) on delete set null,
  email        text not null,
  full_name    text,
  status       text not null check (status in ('sent', 'failed')),
  error        text,
  created_at   timestamptz not null default now()
);

create index email_broadcast_deliveries_broadcast_idx on public.email_broadcast_deliveries (broadcast_id);
create index email_broadcast_deliveries_email_idx on public.email_broadcast_deliveries (lower(email));
create index email_broadcast_deliveries_status_idx on public.email_broadcast_deliveries (status);

alter table public.email_broadcast_deliveries enable row level security;
create policy "email_broadcast_deliveries: admin" on public.email_broadcast_deliveries
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select, insert on public.email_broadcast_deliveries to authenticated;
grant all on public.email_broadcast_deliveries to service_role;

create or replace function public.admin_log_email_broadcast_with_deliveries(
  p_subject          text,
  p_body             text,
  p_audience         text,
  p_from_email       text,
  p_total_recipients int,
  p_sent_count       int,
  p_failed_count     int,
  p_last_error       text default null,
  p_deliveries       jsonb default '[]'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;

  insert into public.email_broadcasts (
    subject, body, audience, from_email, total_recipients, sent_count, failed_count, last_error, created_by
  ) values (
    p_subject, p_body, p_audience, p_from_email, p_total_recipients, p_sent_count, p_failed_count, p_last_error,
    (select auth.uid())
  )
  returning id into v_id;

  if jsonb_typeof(p_deliveries) = 'array' and jsonb_array_length(p_deliveries) > 0 then
    insert into public.email_broadcast_deliveries (broadcast_id, user_id, email, full_name, status, error)
    select
      v_id,
      nullif(d->>'user_id', '')::uuid,
      trim(d->>'email'),
      nullif(trim(coalesce(d->>'full_name', '')), ''),
      d->>'status',
      nullif(trim(coalesce(d->>'error', '')), '')
    from jsonb_array_elements(p_deliveries) as d
    where d->>'email' is not null and d->>'status' in ('sent', 'failed');
  end if;

  return v_id;
end;
$$;
revoke execute on function public.admin_log_email_broadcast_with_deliveries(text, text, text, text, int, int, int, text, jsonb) from public, anon;
grant execute on function public.admin_log_email_broadcast_with_deliveries(text, text, text, text, int, int, int, text, jsonb) to authenticated;

create or replace function public.admin_email_delivery_summary()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sent_list   jsonb;
  v_unsent_list jsonb;
  v_total_sent  int;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;

  with members as (
    select
      u.id as user_id,
      trim(u.email) as email,
      nullif(trim(coalesce(p.full_name, '')), '') as full_name
    from auth.users u
    left join public.profiles p on p.id = u.id
    where u.email is not null and trim(u.email) <> ''
  ),
  stats as (
    select
      m.user_id,
      m.email,
      m.full_name,
      count(d.id) filter (where d.status = 'sent')::int as sent_count,
      count(d.id) filter (where d.status = 'failed')::int as failed_count,
      max(d.created_at) filter (where d.status = 'sent') as last_sent_at,
      (
        select d2.error
        from public.email_broadcast_deliveries d2
        where (d2.user_id = m.user_id or lower(d2.email) = lower(m.email))
          and d2.status = 'failed'
        order by d2.created_at desc
        limit 1
      ) as last_error
    from members m
    left join public.email_broadcast_deliveries d
      on d.user_id = m.user_id or lower(d.email) = lower(m.email)
    group by m.user_id, m.email, m.full_name
  )
  select
    coalesce(
      (select jsonb_agg(
        jsonb_build_object(
          'user_id', s.user_id,
          'email', s.email,
          'full_name', s.full_name,
          'sent_count', s.sent_count,
          'last_sent_at', s.last_sent_at
        )
        order by s.last_sent_at desc nulls last, lower(s.email)
      ) from stats s where s.sent_count > 0),
      '[]'::jsonb
    ),
    coalesce(
      (select jsonb_agg(
        jsonb_build_object(
          'user_id', s.user_id,
          'email', s.email,
          'full_name', s.full_name,
          'sent_count', 0,
          'failed_count', s.failed_count,
          'last_error', s.last_error
        )
        order by s.failed_count desc, lower(s.email)
      ) from stats s where s.sent_count = 0),
      '[]'::jsonb
    ),
    coalesce((select sum(s.sent_count)::int from stats s), 0)
  into v_sent_list, v_unsent_list, v_total_sent;

  return jsonb_build_object(
    'total_sent_emails', v_total_sent,
    'sent_list', v_sent_list,
    'unsent_list', v_unsent_list
  );
end;
$$;
revoke execute on function public.admin_email_delivery_summary() from public, anon;
grant execute on function public.admin_email_delivery_summary() to authenticated;
