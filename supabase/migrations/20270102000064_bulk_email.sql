-- =============================================================================
-- AyoASN — Sistem Kirim Email Bulk (Resend) dari Panel Admin.
-- * email_broadcasts: riwayat pengiriman email massal oleh admin.
-- * admin_email_audience_counts: jumlah penerima per segmen (all / paid / free).
-- * admin_email_recipients: daftar email & nama anggota untuk dikirim lewat Resend.
-- * admin_log_email_broadcast: simpan catatan hasil pengiriman.
-- =============================================================================

create table public.email_broadcasts (
  id               uuid primary key default gen_random_uuid(),
  subject          text not null,
  body             text not null,
  audience         text not null default 'all' check (audience in ('all', 'paid', 'free')),
  from_email       text not null,
  total_recipients int  not null default 0,
  sent_count       int  not null default 0,
  failed_count     int  not null default 0,
  last_error       text,
  created_by       uuid references auth.users (id) on delete set null,
  created_at       timestamptz not null default now()
);

alter table public.email_broadcasts enable row level security;
create policy "email_broadcasts: admin" on public.email_broadcasts
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select, insert on public.email_broadcasts to authenticated;
grant all on public.email_broadcasts to service_role;

create or replace function public.admin_email_audience_counts()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_all  int;
  v_paid int;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;

  select count(*)::int into v_all
  from auth.users u
  where u.email is not null and trim(u.email) <> '';

  select count(*)::int into v_paid
  from auth.users u
  where u.email is not null and trim(u.email) <> ''
    and exists (
      select 1 from public.orders o
      where o.user_id = u.id and o.status = 'paid'
    );

  return jsonb_build_object(
    'all', v_all,
    'paid', v_paid,
    'free', greatest(0, v_all - v_paid)
  );
end;
$$;
revoke execute on function public.admin_email_audience_counts() from public, anon;
grant execute on function public.admin_email_audience_counts() to authenticated;

create or replace function public.admin_email_recipients(p_audience text default 'all')
returns table (
  user_id   uuid,
  email     text,
  full_name text
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  if p_audience not in ('all', 'paid', 'free') then
    raise exception 'INVALID_AUDIENCE';
  end if;

  return query
  select
    u.id,
    trim(u.email)::text,
    nullif(trim(coalesce(p.full_name, '')), '')::text
  from auth.users u
  left join public.profiles p on p.id = u.id
  where u.email is not null
    and trim(u.email) <> ''
    and (
      p_audience = 'all'
      or (p_audience = 'paid' and exists (
        select 1 from public.orders o where o.user_id = u.id and o.status = 'paid'
      ))
      or (p_audience = 'free' and not exists (
        select 1 from public.orders o where o.user_id = u.id and o.status = 'paid'
      ))
    )
  order by u.created_at desc;
end;
$$;
revoke execute on function public.admin_email_recipients(text) from public, anon;
grant execute on function public.admin_email_recipients(text) to authenticated;

create or replace function public.admin_log_email_broadcast(
  p_subject          text,
  p_body             text,
  p_audience         text,
  p_from_email       text,
  p_total_recipients int,
  p_sent_count       int,
  p_failed_count     int,
  p_last_error       text default null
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

  return v_id;
end;
$$;
revoke execute on function public.admin_log_email_broadcast(text, text, text, text, int, int, int, text) from public, anon;
grant execute on function public.admin_log_email_broadcast(text, text, text, text, int, int, int, text) to authenticated;
