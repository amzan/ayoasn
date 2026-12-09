-- =============================================================================
-- AyoASN — Latihan Materi
-- Paket latihan = paket biasa (soal dipasang admin dari bank soal lewat editor paket) dengan
-- is_practice = true: tanpa timer, tanpa lock-down, tidak tampil di katalog/halaman publik tryout,
-- dan tidak dihitung di statistik tryout peserta.
-- =============================================================================

alter table public.packages add column is_practice boolean not null default false;

-- Tanpa timer: batas waktu dibuat sangat longgar (30 hari) agar mesin ujian & penutupan otomatis tetap sama.
create or replace function public._practice_deadline()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select is_practice from public.packages where id = new.package_id) then
    new.deadline_at := now() + interval '30 days';
  end if;
  return new;
end;
$$;
revoke execute on function public._practice_deadline() from public, anon, authenticated;

create trigger attempts_practice_deadline
  before insert on public.attempts
  for each row execute function public._practice_deadline();

-- Daftar paket admin: + is_practice.
create or replace function public.admin_list_packages()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', p.id, 'slug', p.slug, 'title', p.title,
             'category', jsonb_build_object('id', c.id, 'name', c.name),
             'difficulty', p.difficulty, 'duration_minutes', p.duration_minutes,
             'is_premium', p.is_premium, 'price', p.price, 'is_published', p.is_published,
             'is_practice', p.is_practice,
             'updated_at', p.updated_at,
             'sections', public._package_section_status(p.id),
             'attempts', (select count(*) from public.attempts a where a.package_id = p.id)
           ) order by p.is_practice, c.sort_order, p.created_at desc), '[]'::jsonb)
    from public.packages p
    join public.categories c on c.id = p.category_id
  );
end;
$$;

-- ---------- Paket latihan awal: 10 soal TWK, TIU, TKP ----------
-- Diisi 10 soal aktif acak dari bank soal per subtes; terbit otomatis bila soalnya cukup.
-- Admin bisa mengganti soalnya di Admin → Paket → (paket latihan) → Soal.
do $$
declare
  v_cat uuid;
  v_pkg uuid;
  s     text;
  v_n   int;
begin
  select id into v_cat from public.categories order by sort_order, created_at limit 1;
  if v_cat is null then
    return;
  end if;

  foreach s in array array['TWK', 'TIU', 'TKP'] loop
    insert into public.packages (category_id, slug, title, description, duration_minutes, is_practice,
                                 shuffle_questions, shuffle_options, is_published)
    values (v_cat, 'latihan-' || lower(s), 'Latihan ' || s,
            format('Latihan 10 soal %s tanpa batas waktu, lengkap dengan pembahasan.', s),
            600, true, true, true, false)
    on conflict (slug) do nothing
    returning id into v_pkg;
    continue when v_pkg is null;

    insert into public.package_sections (package_id, subtest, sort_order, question_count, passing_grade, correct_points)
    values (v_pkg, s::public.subtest, 1, 10, 0, 5);

    insert into public.package_questions (package_id, question_id, position)
    select v_pkg, q.id, row_number() over (order by random())
    from public.questions q
    where q.subtest = s::public.subtest and q.is_active
    order by random()
    limit 10;
    get diagnostics v_n = row_count;

    if v_n >= 10 then
      update public.packages set is_published = true where id = v_pkg;
    end if;
  end loop;
end;
$$;
