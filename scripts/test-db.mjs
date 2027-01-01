// Uji migrasi + RLS + RPC tanpa Docker, memakai PGlite (Postgres WASM).
// Menirukan bagian Supabase yang dibutuhkan: role anon/authenticated/service_role,
// skema auth (users, uid()), skema storage, dan default privileges.
//
// Jalankan: npm run test:db
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const migrationsDir = join(root, "supabase", "migrations");

const SUPABASE_STUB = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
grant anon, authenticated, service_role to postgres;

create schema auth;
create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  raw_user_meta_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create table auth.identities (
  user_id uuid not null references auth.users(id) on delete cascade, provider text not null
);
create function auth.uid() returns uuid language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'
  )::uuid
$$;
grant usage on schema auth to anon, authenticated, service_role;
create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$$;
grant execute on function auth.uid(), auth.jwt() to anon, authenticated, service_role;

create schema storage;
create table storage.buckets (
  id text primary key, name text not null, public boolean default false,
  file_size_limit bigint, allowed_mime_types text[]
);
create table storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets(id),
  name text,
  owner uuid
);
alter table storage.objects enable row level security;
grant usage on schema storage to anon, authenticated, service_role;
grant all on storage.objects, storage.buckets to anon, authenticated, service_role;

grant usage on schema public to anon, authenticated, service_role;
-- Seperti project Supabase baru: tanpa hak baca/tulis otomatis (migrasi wajib memberi hak eksplisit),
-- tetapi TRUNCATE dkk. tetap diberikan ke setiap tabel baru.
alter default privileges in schema public
  grant truncate, references, trigger, maintain on tables to anon, authenticated, service_role;
`;

let passed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    console.error(`  ✗ ${name}`);
    throw err;
  }
}

const db = new PGlite();

/** Jalankan fn sebagai role tertentu (dengan JWT sub bila ada) di dalam transaksi. */
async function as(role, uid, fn, aal = "aal2") {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('role', $1, true)`, [role]);
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [
      JSON.stringify(uid ? { sub: uid, role, aal } : { role }),
    ]);
    return fn(tx);
  });
}
const asUser = (uid, fn) => as("authenticated", uid, fn);
const asAnon = (fn) => as("anon", null, fn);

async function rpc(uid, name, args = {}) {
  return asUser(uid, async (tx) => {
    const keys = Object.keys(args);
    const sql = `select public.${name}(${keys.map((k, i) => `${k} => $${i + 1}`).join(", ")}) as r`;
    const res = await tx.query(sql, Object.values(args));
    return res.rows[0].r;
  });
}

async function expectError(promise, pattern) {
  try {
    await promise;
  } catch (err) {
    assert.match(String(err.message), pattern);
    return;
  }
  assert.fail(`Diharapkan error ${pattern}, tetapi berhasil`);
}

console.log("Menyiapkan database...");
await db.exec(SUPABASE_STUB);
for (const file of readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort()) {
  await db.exec(readFileSync(join(migrationsDir, file), "utf8"));
  console.log(`  migrasi ${file}`);
}
await db.exec(readFileSync(join(root, "supabase", "seed.sql"), "utf8"));
// Seed dua kali: harus idempoten.
await db.exec(readFileSync(join(root, "supabase", "seed.sql"), "utf8"));
console.log("  seed.sql (2x, idempoten)");

const DEMO = "20000000-0000-4000-8000-000000000001";

const ADMIN = "a0000000-0000-4000-8000-000000000001";
const U1 = "a0000000-0000-4000-8000-000000000002";
const U2 = "a0000000-0000-4000-8000-000000000003";
await db.exec(`
insert into auth.users (id, email, raw_user_meta_data) values
  ('${ADMIN}', 'admin@example.test', '{"full_name":"Admin Satu"}'),
  ('${U1}', 'budi@example.test', '{"full_name":"Budi Santoso","avatar_url":"https://example.test/a.png"}'),
  ('${U2}', 'citra@example.test', '{"name":"Citra"}');
update public.profiles set role = 'admin' where id = '${ADMIN}';
`);

// Kunci jawaban (hanya diketahui skrip uji sebagai superuser).
const keyRows = (
  await db.query(`
    select o.question_id, o.id, o.is_correct, o.weight, q.subtest
    from public.question_options o join public.questions q on q.id = o.question_id`)
).rows;
const optionsByQ = new Map();
for (const r of keyRows) {
  if (!optionsByQ.has(r.question_id)) optionsByQ.set(r.question_id, []);
  optionsByQ.get(r.question_id).push(r);
}
const correctOpt = (qid) => optionsByQ.get(qid).find((o) => o.is_correct).id;
const wrongOpt = (qid) => optionsByQ.get(qid).find((o) => !o.is_correct).id;
const tkpOpt = (qid, w) => optionsByQ.get(qid).find((o) => o.weight === w).id;

console.log("\nSoal demo (seed)");
await test("110 soal demo terpasang dengan sub-materi, kunci & bobot valid", async () => {
  const { rows } = await db.query(`
    select q.subtest, q.topic_id is not null as has_topic, count(*)::int as n_opt,
           count(*) filter (where o.is_correct)::int as n_correct,
           array_agg(o.weight order by o.weight) as weights
    from public.package_questions pq
    join public.questions q on q.id = pq.question_id
    join public.question_options o on o.question_id = q.id
    where pq.package_id = $1
    group by q.id`, [DEMO]);
  const count = (s) => rows.filter((r) => r.subtest === s).length;
  assert.deepEqual([count("TWK"), count("TIU"), count("TKP")], [30, 35, 45]);
  for (const r of rows) {
    assert.ok(r.has_topic, "sub-materi tidak ditemukan");
    assert.equal(r.n_opt, 5);
    if (r.subtest === "TKP") assert.deepEqual(r.weights, [1, 2, 3, 4, 5]);
    else assert.equal(r.n_correct, 1);
  }
});

console.log("\nProfil & peran");
await test("trigger membuat profil dari metadata Google", async () => {
  const { rows } = await db.query(`select id, full_name, avatar_url, role from public.profiles order by full_name`);
  assert.equal(rows.length, 3);
  assert.equal(rows.find((r) => r.id === U1).full_name, "Budi Santoso");
  assert.equal(rows.find((r) => r.id === U2).full_name, "Citra");
});
await test("peserta tidak bisa menaikkan role sendiri", async () => {
  await expectError(
    asUser(U1, (tx) => tx.query(`update public.profiles set role = 'admin' where id = $1`, [U1])),
    /permission denied/,
  );
});
await test("peserta bisa mengubah nama sendiri, bukan milik orang lain", async () => {
  await asUser(U1, (tx) => tx.query(`update public.profiles set full_name = 'Budi S' where id = $1`, [U1]));
  const res = await asUser(U1, (tx) => tx.query(`update public.profiles set full_name = 'x' where id = $1`, [U2]));
  assert.equal(res.affectedRows ?? 0, 0);
  await db.query(`update public.profiles set full_name = 'Budi Santoso' where id = $1`, [U1]);
});
await test("peserta hanya melihat profil sendiri", async () => {
  const { rows } = await asUser(U1, (tx) => tx.query(`select id from public.profiles`));
  assert.deepEqual(rows.map((r) => r.id), [U1]);
});
await test("admin_set_role ditolak untuk peserta", async () => {
  await expectError(rpc(U1, "admin_set_role", { p_user_id: U1, p_role: "admin" }), /FORBIDDEN/);
});

console.log("\nKatalog & kerahasiaan bank soal");
await test("anon bisa membaca kategori, paket & komposisi subtes", async () => {
  const c = await asAnon((tx) => tx.query(`select slug from public.categories order by sort_order`));
  assert.deepEqual(c.rows.map((r) => r.slug), ["cpns", "sekolah-kedinasan", "pppk"]);
  const s = await asAnon((tx) => tx.query(`select sum(question_count)::int as n from public.package_sections where package_id = $1`, [DEMO]));
  assert.equal(s.rows[0].n, 110);
});
await test("anon ditolak membaca questions / question_options", async () => {
  await expectError(asAnon((tx) => tx.query(`select * from public.question_options`)), /permission denied/);
  await expectError(asAnon((tx) => tx.query(`select * from public.questions`)), /permission denied/);
});
await test("peserta login membaca 0 baris dari bank soal", async () => {
  for (const t of ["questions", "question_options", "package_questions"]) {
    const { rows } = await asUser(U1, (tx) => tx.query(`select * from public.${t}`));
    assert.equal(rows.length, 0, t);
  }
});
await test("admin bisa membaca bank soal", async () => {
  const { rows } = await asUser(ADMIN, (tx) => tx.query(`select count(*)::int as n from public.question_options`));
  assert.equal(rows[0].n, 550);
});
await test("paket belum terbit tersembunyi dari publik", async () => {
  await db.query(`insert into public.packages (category_id, slug, title, is_published)
    values ('10000000-0000-4000-8000-000000000001', 'draft-paket', 'Draft', false)`);
  const { rows } = await asAnon((tx) => tx.query(`select slug from public.packages`));
  assert.ok(!rows.some((r) => r.slug === "draft-paket"));
});

console.log("\nAlur ujian");
let attemptId;
let exam;
await test("start_attempt membuat percobaan dengan deadline server", async () => {
  attemptId = await rpc(U1, "start_attempt", { p_package_id: DEMO });
  assert.ok(attemptId);
  const { rows } = await db.query(
    `select extract(epoch from deadline_at - started_at)::int as secs from public.attempts where id = $1`, [attemptId]);
  assert.equal(rows[0].secs, 100 * 60);
});
await test("start_attempt kedua melanjutkan percobaan yang sama", async () => {
  assert.equal(await rpc(U1, "start_attempt", { p_package_id: DEMO }), attemptId);
});
await test("peserta tidak bisa insert/update attempts langsung", async () => {
  await expectError(
    asUser(U1, (tx) => tx.query(`update public.attempts set score_total = 550 where id = $1`, [attemptId])),
    /permission denied/,
  );
  await expectError(
    asUser(U1, (tx) => tx.query(`insert into public.attempt_answers (attempt_id, question_id) values ($1, $1)`, [attemptId])),
    /permission denied/,
  );
});
await test("get_attempt_questions: 110 soal, urutan TWK→TIU→TKP, tanpa kunci", async () => {
  exam = await rpc(U1, "get_attempt_questions", { p_attempt_id: attemptId });
  assert.equal(exam.questions.length, 110);
  assert.deepEqual(
    exam.sections.map((s) => [s.subtest, s.count, s.start]),
    [["TWK", 30, 1], ["TIU", 35, 31], ["TKP", 45, 66]],
  );
  const text = JSON.stringify(exam);
  assert.ok(!/is_correct|weight|explanation/.test(text), "kunci bocor ke klien!");
  assert.deepEqual(exam.questions[0].options.map((o) => o.label), ["A", "B", "C", "D", "E"]);
  assert.ok(exam.attempt.server_now && exam.attempt.deadline_at);
});
await test("peserta lain tidak bisa membuka percobaan ini", async () => {
  await expectError(rpc(U2, "get_attempt_questions", { p_attempt_id: attemptId }), /ATTEMPT_NOT_FOUND/);
  await expectError(rpc(U2, "get_attempt_result", { p_attempt_id: attemptId }), /ATTEMPT_NOT_FOUND/);
  await expectError(rpc(U2, "save_answer", {
    p_attempt_id: attemptId, p_question_id: exam.questions[0].id, p_option_id: null,
  }), /ATTEMPT_NOT_FOUND/);
  const { rows } = await asUser(U2, (tx) => tx.query(`select id from public.attempts`));
  assert.equal(rows.length, 0);
});
await test("save_answer menolak opsi milik soal lain", async () => {
  await expectError(rpc(U1, "save_answer", {
    p_attempt_id: attemptId, p_question_id: exam.questions[0].id, p_option_id: exam.questions[1].options[0].id,
  }), /INVALID_OPTION/);
});
await test("hasil belum bisa dibuka saat ujian berjalan", async () => {
  await expectError(rpc(U1, "get_attempt_result", { p_attempt_id: attemptId }), /ATTEMPT_IN_PROGRESS/);
  await expectError(rpc(U1, "get_attempt_review", { p_attempt_id: attemptId }), /ATTEMPT_IN_PROGRESS/);
});

// Pola jawaban U1: TWK 20 benar/5 salah/5 kosong; TIU 20/10/5; TKP 40 x bobot 4, 5 kosong.
await test("save_answer menyimpan jawaban + ragu-ragu (dan bisa diubah)", async () => {
  const save = (q, opt, doubtful = false) =>
    rpc(U1, "save_answer", { p_attempt_id: attemptId, p_question_id: q.id, p_option_id: opt, p_is_doubtful: doubtful });
  const bySub = (s) => exam.questions.filter((q) => q.subtest === s);
  const [twk, tiu, tkp] = [bySub("TWK"), bySub("TIU"), bySub("TKP")];
  for (let i = 0; i < 30; i++) {
    if (i < 20) await save(twk[i], correctOpt(twk[i].id));
    else if (i < 25) await save(twk[i], wrongOpt(twk[i].id));
  }
  for (let i = 0; i < 35; i++) {
    if (i < 20) await save(tiu[i], correctOpt(tiu[i].id));
    else if (i < 30) await save(tiu[i], wrongOpt(tiu[i].id), i === 29);
  }
  for (let i = 0; i < 40; i++) await save(tkp[i], tkpOpt(tkp[i].id, 4));
  // ubah jawaban lalu kembalikan
  const r = await save(twk[0], wrongOpt(twk[0].id), true);
  assert.equal(r.ok, true);
  await save(twk[0], correctOpt(twk[0].id), false);
  // jawab lalu kosongkan
  await save(tkp[44], tkpOpt(tkp[44].id, 5));
  await save(tkp[44], null);

  const again = await rpc(U1, "get_attempt_questions", { p_attempt_id: attemptId });
  assert.equal(again.questions.filter((q) => q.answer).length, 25 + 30 + 40);
  assert.equal(again.questions.filter((q) => q.doubtful).length, 1);
  assert.equal(again.questions[0].answer, correctOpt(twk[0].id));
});
let result;
await test("submit_attempt menghitung skor di server", async () => {
  result = await rpc(U1, "submit_attempt", { p_attempt_id: attemptId });
  assert.equal(result.status, "submitted");
  assert.equal(result.score_twk, 100);
  assert.equal(result.score_tiu, 100);
  assert.equal(result.score_tkp, 160);
  assert.equal(result.score_total, 360);
  assert.equal(result.correct_count, 40);
  assert.equal(result.wrong_count, 15);
  assert.equal(result.blank_count, 15);
  assert.equal(result.passed, false); // TKP 160 < 166
  const tkp = result.sections.find((s) => s.subtest === "TKP");
  assert.deepEqual([tkp.passed, tkp.max_score, tkp.correct], [false, 225, null]);
  assert.ok(result.sections.find((s) => s.subtest === "TWK").passed);
});
await test("submit ulang idempoten & jawaban setelah selesai ditolak", async () => {
  const again = await rpc(U1, "submit_attempt", { p_attempt_id: attemptId });
  assert.equal(again.score_total, 360);
  const r = await rpc(U1, "save_answer", {
    p_attempt_id: attemptId, p_question_id: exam.questions[0].id, p_option_id: null,
  });
  assert.deepEqual([r.ok, r.reason], [false, "ATTEMPT_CLOSED"]);
});
await test("get_attempt_review membuka kunci & bobot setelah selesai", async () => {
  const review = await rpc(U1, "get_attempt_review", { p_attempt_id: attemptId });
  assert.equal(review.questions.length, 110);
  const first = review.questions[0];
  assert.equal(first.is_correct, true);
  assert.equal(first.points, 5);
  assert.equal(first.options.filter((o) => o.is_correct).length, 1);
  const tkp = review.questions.find((q) => q.subtest === "TKP");
  assert.equal(tkp.points, 4);
  assert.equal(tkp.is_correct, null);
  assert.equal(review.questions.reduce((s, q) => s + q.points, 0), 360);
});

console.log("\nWaktu dari server");
let attempt2;
await test("save_answer setelah deadline → TIME_UP & otomatis expired", async () => {
  attempt2 = await rpc(U2, "start_attempt", { p_package_id: DEMO });
  const ex = await rpc(U2, "get_attempt_questions", { p_attempt_id: attempt2 });
  await rpc(U2, "save_answer", {
    p_attempt_id: attempt2, p_question_id: ex.questions[0].id, p_option_id: correctOpt(ex.questions[0].id),
  });
  await db.query(`update public.attempts set started_at = now() - interval '101 minutes',
                  deadline_at = now() - interval '1 minute' where id = $1`, [attempt2]);
  const r = await rpc(U2, "save_answer", {
    p_attempt_id: attempt2, p_question_id: ex.questions[1].id, p_option_id: correctOpt(ex.questions[1].id),
  });
  assert.deepEqual([r.ok, r.reason, r.status], [false, "TIME_UP", "expired"]);
  const res = await rpc(U2, "get_attempt_result", { p_attempt_id: attempt2 });
  assert.equal(res.status, "expired");
  assert.equal(res.score_twk, 5); // hanya jawaban sebelum deadline yang dihitung
  assert.equal(res.duration_seconds, 100 * 60);
});
await test("get_attempt_questions memfinalisasi percobaan kedaluwarsa (refresh setelah habis)", async () => {
  const a3 = await rpc(U2, "start_attempt", { p_package_id: DEMO });
  await db.query(`update public.attempts set deadline_at = now() - interval '1 minute' where id = $1`, [a3]);
  const ex = await rpc(U2, "get_attempt_questions", { p_attempt_id: a3 });
  assert.equal(ex.attempt.status, "expired");
  assert.equal(ex.questions.length, 0);
});
await test("finalize_expired_attempts (cron) hanya untuk server", async () => {
  const a4 = await rpc(U2, "start_attempt", { p_package_id: DEMO });
  await db.query(`update public.attempts set deadline_at = now() - interval '1 minute' where id = $1`, [a4]);
  await expectError(rpc(U2, "finalize_expired_attempts"), /permission denied/);
  await expectError(rpc(U2, "_finalize_attempt", { p_attempt_id: a4, p_status: "submitted" }), /permission denied/);
  const { rows } = await db.query(`select public.finalize_expired_attempts() as n`);
  assert.equal(rows[0].n, 1);
  const st = await db.query(`select status from public.attempts where id = $1`, [a4]);
  assert.equal(st.rows[0].status, "expired");
});
await test("skor sempurna = 550 dan LULUS", async () => {
  const a5 = await rpc(U2, "start_attempt", { p_package_id: DEMO });
  const ex = await rpc(U2, "get_attempt_questions", { p_attempt_id: a5 });
  for (const q of ex.questions) {
    const opt = q.subtest === "TKP" ? tkpOpt(q.id, 5) : correctOpt(q.id);
    await rpc(U2, "save_answer", { p_attempt_id: a5, p_question_id: q.id, p_option_id: opt });
  }
  const r = await rpc(U2, "submit_attempt", { p_attempt_id: a5 });
  assert.deepEqual([r.score_twk, r.score_tiu, r.score_tkp, r.score_total, r.passed], [150, 175, 225, 550, true]);
});
await test("contoh hitung SKD: TWK 18 benar, TIU 20 benar/2 kosong, TKP 20×5+15×4+10×3 = 380 LULUS", async () => {
  const id = await rpc(U2, "start_attempt", { p_package_id: DEMO });
  const ex = await rpc(U2, "get_attempt_questions", { p_attempt_id: id });
  const bySub = (s) => ex.questions.filter((q) => q.subtest === s);
  const picks = [
    ...bySub("TWK").map((q, i) => (i < 18 ? correctOpt(q.id) : wrongOpt(q.id))),
    ...bySub("TIU").map((q, i) => (i < 20 ? correctOpt(q.id) : i < 33 ? wrongOpt(q.id) : null)),
    ...bySub("TKP").map((q, i) => tkpOpt(q.id, i < 20 ? 5 : i < 35 ? 4 : 3)),
  ];
  const qs = [...bySub("TWK"), ...bySub("TIU"), ...bySub("TKP")];
  for (let i = 0; i < qs.length; i++) {
    if (picks[i]) await rpc(U2, "save_answer", { p_attempt_id: id, p_question_id: qs[i].id, p_option_id: picks[i] });
  }
  const r = await rpc(U2, "submit_attempt", { p_attempt_id: id });
  assert.deepEqual(
    [r.score_twk, r.score_tiu, r.score_tkp, r.score_total, r.passed, r.correct_count, r.wrong_count, r.blank_count],
    [90, 100, 190, 380, true, 38, 25, 2],
  );
  // salah dan kosong sama-sama 0 poin (tanpa sistem minus)
  const tiu = r.sections.find((s) => s.subtest === "TIU");
  assert.deepEqual([tiu.correct, tiu.wrong, tiu.blank, tiu.score, tiu.max_score], [20, 13, 2, 100, 175]);
});

console.log("\nLeaderboard");
await test("peringkat skor terbaik per peserta, menampilkan nama lengkap & formasi", async () => {
  const lb = await rpc(U1, "get_leaderboard", { p_package_id: DEMO, p_limit: 10 });
  assert.equal(lb.total_participants, 2);
  assert.deepEqual(lb.entries.map((e) => [e.rank, e.name, e.score_total]), [[1, "Citra", 550], [2, "Budi Santoso", 360]]);
  assert.equal(lb.me.rank, 2);
  assert.ok(!JSON.stringify(lb).includes("user_id"));
  const anon = await asAnon(async (tx) => (await tx.query(`select public.get_leaderboard($1) as r`, [DEMO])).rows[0].r);
  assert.equal(anon.me, null);
});
await test("start_attempt menyimpan nama lengkap, formasi & ekspektasi skor dan muncul di peringkat", async () => {
  const aForm = await rpc(U1, "start_attempt", {
    p_package_id: DEMO,
    p_full_name: "Budi Santoso Baru",
    p_formation: "Kementerian Keuangan",
    p_expected_score: 450,
  });
  await rpc(U1, "submit_attempt", { p_attempt_id: aForm });
  const { rows } = await db.query(
    `select full_name, formation, expected_score from public.attempts where id = $1`,
    [aForm],
  );
  assert.deepEqual(rows[0], {
    full_name: "Budi Santoso Baru",
    formation: "Kementerian Keuangan",
    expected_score: 450,
  });
  const lb = await rpc(U1, "get_leaderboard", { p_package_id: DEMO, p_limit: 10 });
  assert.equal(lb.me.name, "Budi Santoso Baru");
  assert.equal(lb.me.formation, "Kementerian Keuangan");
  await db.query(`update public.profiles set full_name = 'Budi Santoso' where id = $1`, [U1]);
});

console.log("\nPaket premium & pengacakan");
const PREMIUM = "20000000-0000-4000-8000-0000000000aa";
await test("paket premium ditolak tanpa akses, terbuka setelah admin aktivasi", async () => {
  await db.exec(`
    insert into public.packages (id, category_id, slug, title, is_premium, is_published, shuffle_questions, shuffle_options)
    values ('${PREMIUM}', '10000000-0000-4000-8000-000000000002', 'premium-acak', 'Premium Acak', true, true, true, true);
    insert into public.package_sections (package_id, subtest, sort_order, question_count, passing_grade)
    values ('${PREMIUM}','TWK',1,30,65), ('${PREMIUM}','TIU',2,35,80), ('${PREMIUM}','TKP',3,45,156);
    insert into public.package_questions (package_id, question_id, position)
    select '${PREMIUM}', question_id, position from public.package_questions where package_id = '${DEMO}';
  `);
  assert.equal(await rpc(U1, "can_access_package", { p_package_id: PREMIUM }), false);
  await expectError(rpc(U1, "start_attempt", { p_package_id: PREMIUM }), /PREMIUM_REQUIRED/);
  // peserta tidak bisa memberi akses ke dirinya sendiri
  await expectError(
    asUser(U1, (tx) => tx.query(`insert into public.package_access (user_id, package_id) values ($1, $2)`, [U1, PREMIUM])),
    /row-level security/,
  );
  await asUser(ADMIN, (tx) =>
    tx.query(`insert into public.package_access (user_id, package_id, granted_by) values ($1, $2, $3)`, [U1, PREMIUM, ADMIN]));
  assert.equal(await rpc(U1, "can_access_package", { p_package_id: PREMIUM }), true);
});
await test("acak soal & opsi tetap menjaga urutan subtes dan konsisten setelah refresh", async () => {
  const id = await rpc(U1, "start_attempt", { p_package_id: PREMIUM });
  const a = await rpc(U1, "get_attempt_questions", { p_attempt_id: id });
  const b = await rpc(U1, "get_attempt_questions", { p_attempt_id: id });
  assert.deepEqual(a.questions.map((q) => q.id), b.questions.map((q) => q.id));
  assert.deepEqual(a.questions.map((q) => q.options.map((o) => o.id)), b.questions.map((q) => q.options.map((o) => o.id)));
  const subs = a.questions.map((q) => q.subtest);
  assert.deepEqual([subs.slice(0, 30), subs.slice(30, 65), subs.slice(65)].map((x) => new Set(x).size), [1, 1, 1]);
  assert.deepEqual([subs[0], subs[30], subs[65]], ["TWK", "TIU", "TKP"]);
  const demoOrder = (await db.query(
    `select question_id from public.package_questions where package_id = $1 order by position`, [DEMO])).rows.map((r) => r.question_id);
  assert.notDeepEqual(a.questions.map((q) => q.id), demoOrder, "soal tidak teracak");
});
await test("paket dengan soal kurang → PACKAGE_INCOMPLETE", async () => {
  await db.exec(`update public.package_sections set question_count = 31 where package_id = '${PREMIUM}' and subtest = 'TWK';
                 update public.attempts set status = 'submitted' where package_id = '${PREMIUM}';`);
  await expectError(rpc(U1, "start_attempt", { p_package_id: PREMIUM }), /PACKAGE_INCOMPLETE/);
});
await test("anon tidak bisa memulai ujian", async () => {
  await expectError(
    asAnon((tx) => tx.query(`select public.start_attempt($1)`, [DEMO])),
    /permission denied/,
  );
});

console.log("\nTime Rush");
await test("Time Rush: anon ditolak; peserta dapat soal tanpa kunci; tabel sesi tertutup", async () => {
  await expectError(asAnon((tx) => tx.query(`select public.start_time_rush('TWK')`)), /permission denied/);
  await expectError(rpc(U2, "start_time_rush", { p_subtest: "XYZ" }), /INVALID_SUBTEST/);
  const s = await rpc(U2, "start_time_rush", { p_subtest: "TWK" });
  assert.equal(s.questions.length, 13);
  assert.equal(new Set(s.questions.map((q) => q.id)).size, 13);
  const text = JSON.stringify(s);
  assert.ok(!text.includes("is_correct") && !text.includes("weight"));
  await expectError(asUser(U2, (tx) => tx.query(`select * from public.time_rush_sessions`)), /permission denied/);
});
await test("Time Rush: soal hanya dari paket yang boleh diakses", async () => {
  const pubs = (await db.query(`select id from public.packages where is_published`)).rows.map((r) => r.id);
  await db.query(`update public.packages set is_published = false where id = any($1)`, [pubs]);
  try {
    await expectError(rpc(U2, "start_time_rush", { p_subtest: "TWK" }), /TIME_RUSH_EMPTY/);
    assert.equal((await rpc(ADMIN, "start_time_rush", { p_subtest: "TWK" })).questions.length, 13);
  } finally {
    await db.query(`update public.packages set is_published = true where id = any($1)`, [pubs]);
  }
});
await test("Time Rush: dinilai di server sekali per sesi, hanya soal di sesi itu", async () => {
  const s = await rpc(U2, "start_time_rush", { p_subtest: "TIU" });
  const answers = s.questions.map((q) => ({ question_id: q.id, option_id: correctOpt(q.id) }));
  // soal di luar sesi diabaikan (bukan oracle kunci jawaban)
  const outside = keyRows.find((r) => r.subtest === "TWK");
  answers.push({ question_id: outside.question_id, option_id: outside.id });
  await expectError(
    rpc(U1, "evaluate_time_rush", { p_session_id: s.session_id, p_answers: JSON.stringify(answers) }),
    /TIME_RUSH_NOT_FOUND/,
  );
  const r = await rpc(U2, "evaluate_time_rush", { p_session_id: s.session_id, p_answers: JSON.stringify(answers) });
  assert.equal(Object.keys(r.perfect).length, 16);
  assert.ok(Object.values(r.perfect).every((v) => v === true));
  assert.equal(r.perfect[outside.question_id], undefined);
  await expectError(
    rpc(U2, "evaluate_time_rush", { p_session_id: s.session_id, p_answers: JSON.stringify(answers) }),
    /TIME_RUSH_DONE/,
  );
  const s2 = await rpc(U2, "start_time_rush", { p_subtest: "TIU" });
  const wrong = s2.questions.map((q) => ({ question_id: q.id, option_id: wrongOpt(q.id) }));
  const r2 = await rpc(U2, "evaluate_time_rush", { p_session_id: s2.session_id, p_answers: JSON.stringify(wrong) });
  assert.ok(Object.values(r2.perfect).every((v) => v === false));
});
await test("Time Rush: TKP sempurna = bobot 5; sesi kedaluwarsa & batas sesi per jam", async () => {
  const s = await rpc(U2, "start_time_rush", { p_subtest: "TKP" });
  const ans = s.questions.map((q, i) => ({ question_id: q.id, option_id: tkpOpt(q.id, i === 0 ? 4 : 5) }));
  const r = await rpc(U2, "evaluate_time_rush", { p_session_id: s.session_id, p_answers: JSON.stringify(ans) });
  assert.equal(Object.values(r.perfect).filter(Boolean).length, s.questions.length - 1);

  const old = await rpc(U2, "start_time_rush", { p_subtest: "TWK" });
  await db.query(`update public.time_rush_sessions set created_at = now() - interval '1 hour' where id = $1`, [old.session_id]);
  await expectError(
    rpc(U2, "evaluate_time_rush", { p_session_id: old.session_id, p_answers: "[]" }),
    /TIME_RUSH_EXPIRED/,
  );
  await db.query(`
    insert into public.time_rush_sessions (user_id, subtest, question_ids)
    select $1, 'TWK', '{}' from generate_series(1, 30)`, [U2]);
  await expectError(rpc(U2, "start_time_rush", { p_subtest: "TWK" }), /TIME_RUSH_LIMIT/);
  await db.query(`delete from public.time_rush_sessions where user_id = $1`, [U2]);
});

console.log("\nVoucher");
await test("voucher privat tidak terlihat peserta, voucher publik terlihat", async () => {
  const save = (code, isPublic) =>
    rpc(ADMIN, "admin_save_voucher", {
      p_id: null, p_code: code, p_description: "", p_discount_type: "percent", p_discount_value: 10,
      p_starts_at: null, p_ends_at: new Date(Date.now() + 86_400_000).toISOString(), p_is_active: true,
      p_is_public: isPublic,
    });
  await save("UJIPUBLIK", true);
  await save("UJIPRIVAT", false);
  const codes = (await asUser(U2, (tx) => tx.query(`select code from public.vouchers`))).rows.map((r) => r.code);
  assert.ok(codes.includes("UJIPUBLIK"));
  assert.ok(!codes.includes("UJIPRIVAT"));
  const adminCodes = (await asUser(ADMIN, (tx) => tx.query(`select code from public.vouchers`))).rows.map((r) => r.code);
  assert.ok(adminCodes.includes("UJIPRIVAT"));
  await expectError(asAnon((tx) => tx.query(`select code from public.vouchers`)), /permission denied/);
  await db.query(`delete from public.vouchers where code in ('UJIPUBLIK', 'UJIPRIVAT')`);
});

console.log("\nStorage");
await test("bucket question-images ada; peserta tidak bisa upload, admin bisa", async () => {
  const { rows } = await db.query(`select public from storage.buckets where id = 'question-images'`);
  assert.equal(rows[0].public, true);
  await expectError(
    asUser(U1, (tx) => tx.query(`insert into storage.objects (bucket_id, name) values ('question-images', 'x.png')`)),
    /row-level security/,
  );
  await asUser(ADMIN, (tx) => tx.query(`insert into storage.objects (bucket_id, name) values ('question-images', 'x.png')`));
});


// ---------------------------------------------------------------------------
// Admin (tahap b)
// ---------------------------------------------------------------------------
async function expectDetail(promise, code, detailPattern) {
  try {
    await promise;
  } catch (err) {
    assert.match(String(err.message), code);
    if (detailPattern) assert.match(String(err.detail ?? ""), detailPattern);
    return;
  }
  assert.fail(`Diharapkan error ${code}, tetapi berhasil`);
}
const LABELS = ["A", "B", "C", "D", "E"];
const twk = (over = {}) => ({
  subtest: "TWK",
  body: "Soal buatan admin",
  explanation: "Pembahasan admin",
  options: LABELS.map((l, i) => ({ label: l, body: `Opsi ${l}`, is_correct: i === 1 })),
  ...over,
});
const tkp = (over = {}) => ({
  subtest: "TKP",
  body: "Soal TKP admin",
  options: LABELS.map((l, i) => ({ label: l, body: `Opsi ${l}`, weight: [3, 5, 1, 2, 4][i] })),
  ...over,
});
const saveQ = (uid, id, data) => rpc(uid, "admin_save_question", { p_id: id, p_data: JSON.stringify(data) });
const countQ = async () => Number((await db.query(`select count(*)::int as n from public.questions`)).rows[0].n);

console.log("\nAdmin: bank soal");
let QA;
await test("admin_save_question: hanya admin; membuat soal + opsi", async () => {
  await expectError(saveQ(U1, null, twk()), /FORBIDDEN/);
  QA = await saveQ(ADMIN, null, twk());
  const { rows } = await db.query(
    `select label, is_correct, weight from public.question_options where question_id = $1 order by label`, [QA]);
  assert.deepEqual(rows.map((r) => r.is_correct), [false, true, false, false, false]);
  assert.ok(rows.every((r) => r.weight === null));
  const q = (await db.query(`select created_by, is_active from public.questions where id = $1`, [QA])).rows[0];
  assert.equal(q.created_by, ADMIN);
  assert.equal(q.is_active, true);
});
await test("validasi soal di server (kunci ganda, bobot TKP, label, sub-materi, URL)", async () => {
  const two = twk({ options: LABELS.map((l, i) => ({ label: l, body: l, is_correct: i < 2 })) });
  await expectDetail(saveQ(ADMIN, null, two), /INVALID_QUESTION_DATA/, /tepat satu kunci/);
  const no5 = tkp({ options: LABELS.map((l, i) => ({ label: l, body: l, weight: [1, 2, 3, 4, 4][i] })) });
  await expectDetail(saveQ(ADMIN, null, no5), /INVALID_QUESTION_DATA/, /berbobot 5/);
  const badW = tkp({ options: LABELS.map((l, i) => ({ label: l, body: l, weight: i === 0 ? 6 : 5 })) });
  await expectDetail(saveQ(ADMIN, null, badW), /INVALID_QUESTION_DATA/, /Bobot opsi A/);
  const gap = twk({ options: [{ label: "A", body: "a", is_correct: true }, { label: "C", body: "c" }] });
  await expectDetail(saveQ(ADMIN, null, gap), /INVALID_QUESTION_DATA/, /berurutan/);
  const empty = twk({ options: [{ label: "A", body: "a", is_correct: true }, { label: "B", body: "  " }] });
  await expectDetail(saveQ(ADMIN, null, empty), /INVALID_QUESTION_DATA/, /Opsi B kosong/);
  const tkpTopic = (await db.query(`select id from public.topics where subtest = 'TKP' limit 1`)).rows[0].id;
  await expectDetail(saveQ(ADMIN, null, twk({ topic_id: tkpTopic })), /INVALID_QUESTION_DATA/, /Sub-materi/);
  await expectDetail(saveQ(ADMIN, null, twk({ image_url: "javascript:alert(1)" })), /INVALID_QUESTION_DATA/, /URL gambar/);
  await expectDetail(saveQ(ADMIN, null, twk({ body: "   " })), /INVALID_QUESTION_DATA/, /wajib/);
});
await test("ubah soal: id opsi tetap, opsi yang dihapus hilang, TKP menyimpan bobot", async () => {
  const before = (await db.query(`select id, label from public.question_options where question_id = $1 order by label`, [QA])).rows;
  const four = twk({ body: "Diubah", options: LABELS.slice(0, 4).map((l, i) => ({ label: l, body: `Baru ${l}`, is_correct: i === 3 })) });
  assert.equal(await saveQ(ADMIN, QA, four), QA);
  const after = (await db.query(`select id, label, body, is_correct from public.question_options where question_id = $1 order by label`, [QA])).rows;
  assert.deepEqual(after.map((r) => r.id), before.slice(0, 4).map((r) => r.id));
  assert.deepEqual(after.map((r) => r.is_correct), [false, false, false, true]);
  // ubah ke TKP (soal belum pernah dipakai → boleh)
  await saveQ(ADMIN, QA, tkp());
  const w = (await db.query(`select weight, is_correct from public.question_options where question_id = $1 order by label`, [QA])).rows;
  assert.deepEqual(w.map((r) => r.weight), [3, 5, 1, 2, 4]);
  assert.ok(w.every((r) => r.is_correct === false));
});
await test("soal yang pernah dikerjakan tidak bisa diubah subtesnya", async () => {
  // Sejak migrasi 041 soal terpakai boleh dihapus (lihat uji penghapusan di bawah); subtesnya tetap terkunci.
  const used = (await db.query(`select question_order[1] as q from public.attempts limit 1`)).rows[0].q;
  await expectError(saveQ(ADMIN, used, tkp()), /QUESTION_IN_USE/);
  // isi boleh diperbaiki & dinonaktifkan
  await saveQ(ADMIN, used, twk({ body: "Diperbaiki", is_active: false }));
  // soal yang belum dipakai bisa dihapus
  await rpc(ADMIN, "admin_delete_question", { p_id: QA });
  assert.equal((await db.query(`select 1 from public.questions where id = $1`, [QA])).rows.length, 0);
  await saveQ(ADMIN, used, twk({ body: "Diperbaiki", is_active: true }));
});
await test("soal terpakai bisa dihapus: dibersihkan dari paket & urutan percobaan", async () => {
  await expectError(rpc(U1, "admin_delete_question", { p_id: QA }), /FORBIDDEN/);
  const extra = await saveQ(ADMIN, null, twk({ body: "Soal sementara terpakai" }));
  const [att] = (await db.query(`select id from public.attempts limit 1`)).rows;
  await db.query(
    `update public.attempts set question_order = question_order || $1::uuid,
       option_order = option_order || jsonb_build_object($1::text, '[]'::jsonb) where id = $2`, [extra, att.id]);
  await rpc(ADMIN, "admin_delete_question", { p_id: extra });
  assert.equal((await db.query(`select 1 from public.questions where id = $1`, [extra])).rows.length, 0);
  const a = (await db.query(`select question_order, option_order from public.attempts where id = $1`, [att.id])).rows[0];
  assert.ok(!a.question_order.includes(extra));
  assert.equal(a.option_order[extra], undefined);
});
await test("fungsi internal & admin tidak bisa dipanggil anon / langsung", async () => {
  await expectError(
    asUser(ADMIN, (tx) => tx.query(`select public._admin_write_question(null, '{}'::jsonb, null)`)),
    /permission denied/,
  );
  await expectError(asAnon((tx) => tx.query(`select public.admin_stats()`)), /permission denied/);
  await expectError(asAnon((tx) => tx.query(`select public.admin_list_users()`)), /permission denied/);
});

console.log("\nAdmin: import massal");
let IMPORT_PKG;
await test("import: semua baris tersimpan, sub-materi baru dibuat, soal dipasang ke paket", async () => {
  IMPORT_PKG = await rpc(ADMIN, "admin_save_package", {
    p_id: null,
    p_data: JSON.stringify({
      category_id: "10000000-0000-4000-8000-000000000001", slug: "paket-impor", title: "Paket Impor",
      sections: [{ subtest: "TWK", question_count: 2, passing_grade: 5 }, { subtest: "TKP", question_count: 1, passing_grade: 3 }],
    }),
  });
  const n0 = await countQ();
  const res = await rpc(ADMIN, "admin_import_questions", {
    p_rows: JSON.stringify([
      { row: 2, ...twk({ topic: "Nasionalisme" }) },
      { row: 3, ...twk({ topic: "Topik Baru Impor" }) },
      { row: 4, ...tkp({ topic: "pelayanan publik" }) },
    ]),
    p_package_id: IMPORT_PKG,
  });
  assert.deepEqual(res, { inserted: 3, attached: 3, topics_created: 1 });
  assert.equal(await countQ(), n0 + 3);
  const st = await rpc(ADMIN, "admin_package_status", { p_package_id: IMPORT_PKG });
  assert.deepEqual(st.map((s) => [s.subtest, s.assigned]), [["TWK", 2], ["TKP", 1]]);
});
await test("import: kolom paket per baris; pilihan di halaman hanya untuk baris yang kosong", async () => {
  const mk = (slug) => rpc(ADMIN, "admin_save_package", {
    p_id: null,
    p_data: JSON.stringify({
      category_id: "10000000-0000-4000-8000-000000000001", slug, title: slug,
      sections: [{ subtest: "TWK", question_count: 2, passing_grade: 5 }],
    }),
  });
  const [A, B] = [await mk("impor-a"), await mk("impor-b")];
  const imp = (rows, pkg) => rpc(ADMIN, "admin_import_questions", { p_rows: JSON.stringify(rows), p_package_id: pkg });
  const row = (n, package_ids, over = {}) => ({ row: n, id: null, package_ids, ...twk({ body: `Impor ${n}`, ...over }) });
  const inside = async (p) => (await db.query(
    `select q.body, q.difficulty::text as d, q.is_active as a, pq.position as pos from public.package_questions pq
     join public.questions q on q.id = pq.question_id where pq.package_id = $1 order by pq.position`, [p])).rows;
  const res = await imp([row(2, [A, B], { difficulty: "sulit", is_active: false }), row(3, []), row(4, [B])], A);
  assert.deepEqual([res.inserted, res.attached], [3, 3]);
  assert.deepEqual(await inside(A), [{ body: "Impor 2", d: "sulit", a: false, pos: 1 }, { body: "Impor 3", d: "sedang", a: true, pos: 2 }]);
  assert.deepEqual((await inside(B)).map((q) => [q.body, q.pos]), [["Impor 2", 1], ["Impor 4", 2]]);
  assert.equal((await imp([row(5, [])], null)).attached, 0);
  const n = await countQ();
  await expectError(imp([row(6, [A]), row(7, ["99999999-0000-4000-8000-000000000009"])], null), /PACKAGE_NOT_FOUND/);
  assert.equal(await countQ(), n);
});
await test("import: satu baris salah → tidak ada yang tersimpan, pesan menyebut nomor baris", async () => {
  const n0 = await countQ();
  const t0 = (await db.query(`select count(*)::int as n from public.topics`)).rows[0].n;
  await expectDetail(
    rpc(ADMIN, "admin_import_questions", {
      p_rows: JSON.stringify([{ row: 2, ...twk({ topic: "Topik Batal" }) }, { row: 7, ...tkp({ options: [{ label: "A", body: "x", weight: 1 }, { label: "B", body: "y", weight: 2 }] }) }]),
      p_package_id: null,
    }),
    /INVALID_QUESTION_DATA/,
    /^Baris 7: .*berbobot 5/,
  );
  assert.equal(await countQ(), n0);
  assert.equal((await db.query(`select count(*)::int as n from public.topics`)).rows[0].n, t0);
  await expectError(rpc(U1, "admin_import_questions", { p_rows: JSON.stringify([twk()]), p_package_id: null }), /FORBIDDEN/);
});

console.log("\nAdmin: paket");
await test("simpan paket: validasi slug, ambang batas, & penerbitan paket tidak lengkap ditolak", async () => {
  const base = {
    category_id: "10000000-0000-4000-8000-000000000001", slug: "paket-impor", title: "Paket Impor",
    sections: [{ subtest: "TWK", question_count: 3, passing_grade: 5 }, { subtest: "TKP", question_count: 1, passing_grade: 3 }],
  };
  await expectError(rpc(ADMIN, "admin_save_package", { p_id: null, p_data: JSON.stringify(base) }), /SLUG_TAKEN/);
  await expectDetail(
    rpc(ADMIN, "admin_save_package", { p_id: null, p_data: JSON.stringify({ ...base, slug: "Slug Salah" }) }),
    /INVALID_PACKAGE_DATA/, /Slug/);
  await expectDetail(
    rpc(ADMIN, "admin_save_package", {
      p_id: IMPORT_PKG,
      p_data: JSON.stringify({ ...base, sections: [{ subtest: "TKP", question_count: 1, passing_grade: 6 }] }),
    }),
    /INVALID_PACKAGE_DATA/, /TKP/);
  await expectDetail(
    rpc(ADMIN, "admin_save_package", { p_id: IMPORT_PKG, p_data: JSON.stringify({ ...base, is_published: true }) }),
    /PACKAGE_INCOMPLETE/, /TWK membutuhkan 3 soal aktif, baru ada 2/);
  const p = (await db.query(`select is_published from public.packages where id = $1`, [IMPORT_PKG])).rows[0];
  assert.equal(p.is_published, false, "penolakan harus membatalkan seluruh perubahan");
  await expectError(rpc(U1, "admin_save_package", { p_id: null, p_data: JSON.stringify({ ...base, slug: "x" }) }), /FORBIDDEN/);
  // simpan konfigurasi 3 soal TWK sebagai draf
  await rpc(ADMIN, "admin_save_package", { p_id: IMPORT_PKG, p_data: JSON.stringify(base) });
});
await test("isi otomatis melengkapi kekurangan; paket lalu bisa diterbitkan & dikerjakan", async () => {
  // Sejak migrasi 045 isi otomatis hanya memakai soal yang belum dipasang di paket mana pun.
  await saveQ(ADMIN, null, twk({ body: "Soal TWK cadangan (belum dipasang)" }));
  const added = await rpc(ADMIN, "admin_autofill_package", { p_package_id: IMPORT_PKG });
  assert.equal(added, 1);
  const st = await rpc(ADMIN, "admin_package_status", { p_package_id: IMPORT_PKG });
  assert.deepEqual(st.map((s) => [s.subtest, s.assigned, s.question_count]), [["TWK", 3, 3], ["TKP", 1, 1]]);
  await rpc(ADMIN, "admin_save_package", {
    p_id: IMPORT_PKG,
    p_data: JSON.stringify({
      category_id: "10000000-0000-4000-8000-000000000001", slug: "paket-impor", title: "Paket Impor (terbit)",
      duration_minutes: 10, is_published: true,
      sections: [{ subtest: "TWK", question_count: 3, passing_grade: 5 }, { subtest: "TKP", question_count: 1, passing_grade: 3 }],
    }),
  });
  const id = await rpc(U2, "start_attempt", { p_package_id: IMPORT_PKG });
  const ex = await rpc(U2, "get_attempt_questions", { p_attempt_id: id });
  assert.equal(ex.questions.length, 4);
  const r = await rpc(U2, "submit_attempt", { p_attempt_id: id });
  assert.equal(r.sections[0].max_score, 15);
  assert.equal(r.sections[1].max_score, 5);
});
await test("urutan soal paket bisa dinaikkan/diturunkan dalam subtes yang sama", async () => {
  const order = async () => (await db.query(
    `select pq.question_id from public.package_questions pq join public.questions q on q.id = pq.question_id
     where pq.package_id = $1 and q.subtest = 'TWK' order by pq.position`, [IMPORT_PKG])).rows.map((r) => r.question_id);
  const o1 = await order();
  await rpc(ADMIN, "admin_move_package_question", { p_package_id: IMPORT_PKG, p_question_id: o1[2], p_direction: -1 });
  assert.deepEqual(await order(), [o1[0], o1[2], o1[1]]);
  await rpc(ADMIN, "admin_move_package_question", { p_package_id: IMPORT_PKG, p_question_id: o1[0], p_direction: -1 });
  assert.deepEqual(await order(), [o1[0], o1[2], o1[1]], "soal pertama tidak bisa naik lagi");
  await rpc(ADMIN, "admin_remove_package_question", { p_package_id: IMPORT_PKG, p_question_id: o1[1] });
  assert.deepEqual(await order(), [o1[0], o1[2]]);
  assert.equal(await rpc(ADMIN, "admin_add_package_questions", { p_package_id: IMPORT_PKG, p_question_ids: [o1[1], o1[0]] }), 1);
  assert.deepEqual(await order(), [o1[0], o1[2], o1[1]]);
});
await test("paket yang pernah dikerjakan tidak bisa dihapus; paket kosong bisa", async () => {
  await expectError(rpc(ADMIN, "admin_delete_package", { p_id: IMPORT_PKG }), /PACKAGE_IN_USE/);
  const tmp = await rpc(ADMIN, "admin_save_package", {
    p_id: null,
    p_data: JSON.stringify({ category_id: "10000000-0000-4000-8000-000000000003", slug: "sementara", title: "Sementara",
      sections: [{ subtest: "TIU", question_count: 5, passing_grade: 0 }] }),
  });
  await rpc(ADMIN, "admin_delete_package", { p_id: tmp });
  const list = await rpc(ADMIN, "admin_list_packages");
  assert.ok(list.some((p) => p.id === IMPORT_PKG && p.attempts === 1));
  assert.ok(!list.some((p) => p.id === tmp));
  await expectError(rpc(U1, "admin_list_packages"), /FORBIDDEN/);
});

await test("isi otomatis tryout: semua sub topik terwakili proporsional, soal belum terpakai diutamakan", async () => {
  // Bank TIU khusus uji: topik A 6 soal, B 3 soal, C 1 soal (soal TIU lain dinonaktifkan sementara).
  const { rows: prev } = await db.query(`update public.questions set is_active = false where subtest = 'TIU' and is_active returning id`);
  const topic = async (name) =>
    (await db.query(`insert into public.topics (subtest, name) values ('TIU', $1) returning id`, [name])).rows[0].id;
  const [ta, tb, tc] = [await topic("Uji A"), await topic("Uji B"), await topic("Uji C")];
  const qs = {};
  for (const [t, n, key] of [[ta, 6, "A"], [tb, 3, "B"], [tc, 1, "C"]]) {
    qs[key] = (await db.query(
      `insert into public.questions (subtest, topic_id, body) select 'TIU', $1, 'uji ' || g from generate_series(1, $2) g returning id`,
      [t, n])).rows.map((r) => r.id);
  }
  const mk = (slug) => rpc(ADMIN, "admin_save_package", {
    p_id: null,
    p_data: JSON.stringify({ category_id: "10000000-0000-4000-8000-000000000003", slug, title: slug,
      sections: [{ subtest: "TIU", question_count: 5, passing_grade: 0 }] }),
  });
  const p0 = await mk("uji-isi-0");
  await rpc(ADMIN, "admin_add_package_questions", { p_package_id: p0, p_question_ids: qs.A.slice(0, 2) });
  const p1 = await mk("uji-isi-1");
  assert.equal(await rpc(ADMIN, "admin_autofill_package", { p_package_id: p1 }), 5);
  const picked = (await db.query(`select question_id from public.package_questions where package_id = $1`, [p1])).rows.map((r) => r.question_id);
  const per = (k) => picked.filter((id) => qs[k].includes(id)).length;
  // Soal yang sudah dipakai paket lain tidak masuk bank (migrasi 045): bobot A 4, B 3, C 1 → 2/2/1.
  assert.deepEqual([per("A"), per("B"), per("C")], [2, 2, 1]);
  assert.ok(!picked.some((id) => qs.A.slice(0, 2).includes(id)), "soal yang sudah dipakai paket lain tidak diambil");

  const p2 = await mk("uji-isi-latihan");
  await db.query(`update public.packages set is_practice = true where id = $1`, [p2]);
  // Paket latihan hanya mengambil soal yang belum dipasang di paket mana pun: tersisa A 2, B 1, C 0.
  assert.equal(await rpc(ADMIN, "admin_autofill_package", { p_package_id: p2 }), 3);

  for (const p of [p0, p1, p2]) await rpc(ADMIN, "admin_delete_package", { p_id: p });
  await db.query(`delete from public.questions where topic_id = any($1)`, [[ta, tb, tc]]);
  await db.query(`delete from public.topics where id = any($1)`, [[ta, tb, tc]]);
  await db.query(`update public.questions set is_active = true where id = any($1)`, [prev.map((r) => r.id)]);
});

console.log("\nAdmin: pengguna, akses & statistik");
await test("admin_list_users: email dari auth.users, pencarian, hanya admin", async () => {
  const all = await rpc(ADMIN, "admin_list_users", {});
  assert.equal(all.total, 3);
  const found = await rpc(ADMIN, "admin_list_users", { p_search: "citra@" });
  assert.equal(found.total, 1);
  assert.equal(found.users[0].email, "citra@example.test");
  await expectError(rpc(U1, "admin_list_users", {}), /FORBIDDEN/);
});
await test("admin tanpa verifikasi dua langkah (aal1) diperlakukan sebagai peserta", async () => {
  const aal1 = (fn) => as("authenticated", ADMIN, fn, "aal1");
  const { rows } = await aal1((tx) => tx.query(`select public.is_admin() as a, (select count(*)::int from public.questions) as q`));
  assert.deepEqual(rows[0], { a: false, q: 0 }, "bank soal tertutup bagi sesi aal1");
  await expectError(aal1((tx) => tx.query(`select public.admin_stats()`)), /FORBIDDEN/);
  assert.equal(await rpc(ADMIN, "is_admin"), true, "sesi aal2 tetap admin");
});
await test("aktivasi premium: berlaku, kedaluwarsa, dan dicabut", async () => {
  await rpc(ADMIN, "admin_revoke_access", { p_user_id: U1, p_package_id: PREMIUM });
  assert.equal(await rpc(U1, "can_access_package", { p_package_id: PREMIUM }), false);
  await rpc(ADMIN, "admin_grant_access", { p_user_id: U1, p_package_id: PREMIUM, p_expires_at: "2000-01-01T00:00:00Z" });
  assert.equal(await rpc(U1, "can_access_package", { p_package_id: PREMIUM }), false, "akses kedaluwarsa");
  await rpc(ADMIN, "admin_grant_access", { p_user_id: U1, p_package_id: PREMIUM, p_expires_at: null });
  assert.equal(await rpc(U1, "can_access_package", { p_package_id: PREMIUM }), true);
  const u = (await rpc(ADMIN, "admin_list_users", { p_search: "budi" })).users[0];
  assert.equal(u.access[0].active, true);
  assert.equal(u.access[0].title, "Premium Acak");
  await expectError(rpc(U1, "admin_grant_access", { p_user_id: U1, p_package_id: PREMIUM }), /FORBIDDEN/);
  await expectError(rpc(ADMIN, "admin_grant_access", { p_user_id: DEMO, p_package_id: PREMIUM }), /USER_NOT_FOUND/);
});
await test("admin_stats: ringkasan, tren 14 hari, per paket", async () => {
  const s = await rpc(ADMIN, "admin_stats");
  assert.equal(s.users, 3);
  assert.equal(s.daily.length, 14);
  assert.ok(s.attempts.finished >= 4);
  assert.ok(s.by_package.some((p) => p.id === DEMO));
  assert.ok(s.questions.TWK >= 30);
  assert.ok(Array.isArray(s.hardest));
  assert.ok(!JSON.stringify(s).includes("is_correct"));
  await expectError(rpc(U1, "admin_stats"), /FORBIDDEN/);
});
await test("bucket gambar dibatasi 2 MB & tipe gambar raster", async () => {
  const b = (await db.query(`select file_size_limit, allowed_mime_types from storage.buckets where id = 'question-images'`)).rows[0];
  assert.equal(Number(b.file_size_limit), 2097152);
  assert.ok(!b.allowed_mime_types.includes("image/svg+xml"));
});

console.log("\nPembelian paket (orders)");
const FOR_SALE = "20000000-0000-4000-8000-0000000000bb";
await db.exec(`
  insert into public.packages (id, category_id, slug, title, is_premium, is_published, price)
  values ('${FOR_SALE}', '10000000-0000-4000-8000-000000000002', 'dijual', 'Paket Dijual', true, true, 25000);
`);
const fulfill = (orderId, amount) =>
  as("service_role", null, (tx) => tx.query(`select public.fulfill_order($1, $2)`, [orderId, amount]));
await test("create_order memakai harga paket; peserta tidak bisa menulis/melunasi sendiri", async () => {
  const o = await rpc(U2, "create_order", { p_package_id: FOR_SALE });
  assert.equal(o.amount, 25000);
  await expectError(rpc(U2, "create_order", { p_package_id: DEMO }), /NOT_FOR_SALE/);
  await expectError(rpc(U2, "fulfill_order", { p_order_id: o.id, p_amount: 25000 }), /permission denied/);
  await expectError(
    asUser(U2, (tx) => tx.query(`update public.orders set status = 'paid' where id = $1`, [o.id])),
    /permission denied/,
  );
  const { rows } = await asUser(U1, (tx) => tx.query(`select id from public.orders`));
  assert.equal(rows.length, 0, "order orang lain terlihat");
});
await test("fulfill_order: jumlah salah ditolak, lunas memberi akses, idempoten", async () => {
  const o = await rpc(U2, "create_order", { p_package_id: FOR_SALE });
  await expectError(fulfill(o.id, 1000), /AMOUNT_MISMATCH/);
  assert.equal(await rpc(U2, "can_access_package", { p_package_id: FOR_SALE }), false);
  await fulfill(o.id, 25000);
  await fulfill(o.id, 25000);
  assert.equal(await rpc(U2, "can_access_package", { p_package_id: FOR_SALE }), true);
  const status = (await db.query(`select status from public.orders where id = $1`, [o.id])).rows[0].status;
  assert.equal(status, "paid");
  await expectError(rpc(U2, "create_order", { p_package_id: FOR_SALE }), /ALREADY_OWNED/);
});

console.log("\nPaket bundel");
const BUNDLE = "30000000-0000-4000-8000-000000000001";
const LATER = "20000000-0000-4000-8000-0000000000cc";
await db.exec(`
  insert into public.packages (id, category_id, slug, title, is_premium, is_published)
  values ('${LATER}', '10000000-0000-4000-8000-000000000002', 'tambahan', 'Paket Tambahan', true, true);
`);
// admin_save_bundle sejak migrasi 035 juga menerima nama & deskripsi: pakai nilai yang tersimpan.
async function saveBundle(uid, id, price, ids) {
  const { rows } = await db.query(`select title, description from public.bundles where id = $1`, [id]);
  return rpc(uid, "admin_save_bundle", {
    p_bundle_id: id, p_title: rows[0]?.title ?? "Bundel uji", p_description: rows[0]?.description ?? "",
    p_price: price, p_package_ids: ids,
  });
}
await test("admin_save_bundle: hanya admin, harga & isi tersimpan", async () => {
  await expectError(saveBundle(U1, BUNDLE, 1, []), /FORBIDDEN/);
  await saveBundle(ADMIN, BUNDLE, 49000, [PREMIUM]);
  const { rows } = await asAnon((tx) => tx.query(`select package_id from public.bundle_packages`));
  assert.deepEqual(rows.map((r) => r.package_id), [PREMIUM]);
});
await test("beli bundel: order pending dipakai ulang, lunas membuka isi bundel + tryout yang ditambah belakangan", async () => {
  const o = await rpc(U2, "create_order", { p_bundle_id: BUNDLE });
  assert.equal(o.amount, 49000);
  assert.equal((await rpc(U2, "create_order", { p_bundle_id: BUNDLE })).id, o.id, "order pending tidak dipakai ulang");
  await expectError(rpc(U2, "create_order", { p_package_id: FOR_SALE, p_bundle_id: BUNDLE }), /NOT_FOR_SALE/);
  assert.equal(await rpc(U2, "can_access_package", { p_package_id: PREMIUM }), false);
  await fulfill(o.id, 49000);
  assert.equal(await rpc(U2, "can_access_package", { p_package_id: PREMIUM }), true);
  assert.equal(await rpc(U2, "can_access_package", { p_package_id: LATER }), false);
  await saveBundle(ADMIN, BUNDLE, 49000, [PREMIUM, LATER]);
  assert.equal(await rpc(U2, "can_access_package", { p_package_id: LATER }), true, "tryout baru di bundel");
  assert.equal(await rpc(U1, "can_access_package", { p_package_id: LATER }), false, "bukan pemilik bundel");
  await expectError(rpc(U2, "create_order", { p_bundle_id: BUNDLE }), /ALREADY_OWNED/);
});
await test("admin_list_orders: semua transaksi + email pembeli, hanya admin", async () => {
  const r = await rpc(ADMIN, "admin_list_orders", { p_search: "citra" });
  assert.ok(r.orders.some((o) => o.is_bundle && o.status === "paid" && o.email === "citra@example.test"));
  assert.ok(r.paid_total >= 49000 + 25000);
  await expectError(rpc(U2, "admin_list_orders"), /FORBIDDEN/);
});

console.log("\nAktivitas terbaru (beranda)");
await test("public_recent_activity: nama disingkat, tanpa email/ID, tanpa admin", async () => {
  const r = await asAnon((tx) => tx.query(`select public.public_recent_activity() as r`)).then((x) => x.rows[0].r);
  assert.ok(Array.isArray(r.recent));
  assert.ok(r.recent.length > 0, "percobaan peserta yang selesai harus muncul");
  assert.deepEqual(Object.keys(r.recent[0]).sort(), ["at", "name", "title"]);
  const names = new Set(r.recent.map((x) => x.name));
  assert.ok(names.has("Budi S."), `nama harus disingkat, dapat ${[...names]}`);
  const json = JSON.stringify(r);
  assert.ok(![U1, U2, ADMIN, "santoso", "example.test", "admin satu"].some((s) => json.toLowerCase().includes(s.toLowerCase())));
  assert.ok(r.week_users >= 1);
});
await test("public_recent_activity: peringkat 1–5 & pembelian lunas, tanpa nominal/ID/admin/latihan", async () => {
  const get = () => asAnon((tx) => tx.query(`select public.public_recent_activity() as r`)).then((x) => x.rows[0].r);
  const r = await get();
  assert.deepEqual(Object.keys(r.purchases[0]).sort(), ["at", "name", "title"]);
  const paid = (await db.query(`
    select count(*)::int as n from public.orders o join public.profiles p on p.id = o.user_id and p.role = 'user'
    where o.status = 'paid'`)).rows[0].n;
  assert.equal(r.purchases.length, Math.min(10, paid), "hanya order lunas");
  assert.ok(r.purchases.some((p) => p.title === "Paket TryOut") && r.purchases.some((p) => p.title === "Paket Dijual"));

  // 6 peserta + 1 admin dengan skor tinggi; peserta pertama punya dua percobaan; satu nama berisi email.
  const uid = (i) => `a0000000-0000-4000-8000-0000000001${String(i).padStart(2, "0")}`;
  await db.exec("begin");
  try {
    for (let i = 1; i <= 7; i++) {
      await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, jsonb_build_object('full_name', $3::text))`,
        [uid(i), `top${i}@example.test`, i === 2 ? "top2@example.test" : `juara  ke${i} zeta`]);
      await db.query(`insert into public.attempts (user_id, package_id, status, deadline_at, submitted_at, question_order, option_order, score_twk, score_tiu, score_tkp, score_total)
        values ($1, $2, 'submitted', now(), now(), '{}', '{}', 0, 0, 0, $3)`, [uid(i), DEMO, 1000 - i]);
    }
    await db.query(`insert into public.attempts (user_id, package_id, status, deadline_at, submitted_at, question_order, option_order, score_twk, score_tiu, score_tkp, score_total)
      values ($1, $2, 'submitted', now(), now(), '{}', '{}', 0, 0, 0, 998)`, [uid(1), DEMO]);
    await db.query(`update public.profiles set role = 'admin' where id = $1`, [uid(7)]);
    await db.query(`update public.attempts set score_total = 2000 where user_id = $1`, [uid(7)]);
    const { top } = (await db.query(`select public.public_recent_activity() as r`)).rows[0].r;
    assert.deepEqual(top.map((t) => [t.rank, t.score]), [[1, 999], [2, 998], [3, 997], [4, 996], [5, 995]]);
    assert.deepEqual(Object.keys(top[0]).sort(), ["name", "rank", "score"]);
    assert.equal(top[0].name, "Juara Z.");
    assert.equal(top[1].name, null, "email tidak boleh tampil sebagai nama");
    await db.query(`update public.packages set is_practice = true where id = $1`, [DEMO]);
    const after = (await db.query(`select public.public_recent_activity() as r`)).rows[0].r;
    assert.ok(!after.top.some((t) => t.score > 900), "latihan ikut peringkat");
  } finally {
    await db.exec("rollback");
  }
});

console.log("\nAffiliate");
const N1 = "a0000000-0000-4000-8000-0000000000f1";
const N2 = "a0000000-0000-4000-8000-0000000000f2";
const N3 = "a0000000-0000-4000-8000-0000000000f3";
const N4 = "a0000000-0000-4000-8000-0000000000f4";
const codeOf = async (id) => (await db.query(`select affiliate_code from public.profiles where id = $1`, [id])).rows[0].affiliate_code;
const refOf = async (id) => (await db.query(`select referred_by from public.profiles where id = $1`, [id])).rows[0].referred_by;
await test("setiap pengguna punya kode unik; ?ref saat daftar email mencatat perujuk", async () => {
  const { rows } = await db.query(`select count(*)::int as n, count(distinct affiliate_code)::int as d from public.profiles`);
  assert.equal(rows[0].n, rows[0].d);
  const code = await codeOf(U1);
  assert.match(code, /^[A-Z0-9]{7}$/);
  await db.query(
    `insert into auth.users (id, email, raw_user_meta_data) values
      ($1, 'n1@example.test', jsonb_build_object('full_name', 'N1', 'ref', lower($3::text))),
      ($2, 'n2@example.test', '{"full_name":"N2","ref":"SALAH99"}')`,
    [N1, N2, code],
  );
  assert.equal(await refOf(N1), U1);
  assert.equal(await refOf(N2), null, "kode salah diabaikan");
  assert.match(await codeOf(N1), /^[A-Z0-9]{7}$/);
});
await test("claim_referral (Google): hanya akun baru, sekali, bukan diri sendiri", async () => {
  const code = await codeOf(U1);
  await db.query(
    `insert into auth.users (id, email) values ($1, 'n3@example.test'), ($2, 'n4@example.test')`,
    [N3, N4],
  );
  await db.query(`update public.profiles set created_at = now() - interval '2 days' where id = $1`, [N4]);
  assert.equal(await rpc(U1, "claim_referral", { p_code: code }), false, "rujuk diri sendiri");
  assert.equal(await rpc(N4, "claim_referral", { p_code: code }), false, "akun lama");
  assert.equal(await rpc(U2, "claim_referral", { p_code: code }), false, "sudah pernah membeli");
  assert.equal(await rpc(N3, "claim_referral", { p_code: code }), true);
  assert.equal(await rpc(N3, "claim_referral", { p_code: await codeOf(N2) }), false, "perujuk tidak bisa diganti");
  assert.equal(await refOf(N3), U1);
  await expectError(
    asUser(N3, (tx) => tx.query(`update public.profiles set referred_by = null where id = $1`, [N3])),
    /permission denied/,
  );
});
const commissionsOf = async (id) =>
  (await db.query(`select amount, rate from public.affiliate_commissions where affiliate_id = $1 order by created_at`, [id])).rows;
await test("komisi 20% dari setiap transaksi (satuan & bundel) tanpa batas waktu, sekali per order; persen baru berlaku ke depan", async () => {
  const o1 = await rpc(N1, "create_order", { p_bundle_id: BUNDLE });
  await fulfill(o1.id, 49000);
  await fulfill(o1.id, 49000);
  assert.deepEqual((await commissionsOf(U1)).map((c) => c.amount), [9800]);
  const o2 = await rpc(N3, "create_order", { p_package_id: FOR_SALE });
  await fulfill(o2.id, 25000);
  assert.deepEqual((await commissionsOf(U1)).map((c) => c.amount), [9800, 5000], "paket satuan ikut berkomisi");
  await expectError(rpc(U1, "admin_save_affiliate_settings", { p_rate: 50, p_min_payout: 0 }), /FORBIDDEN/);
  await rpc(ADMIN, "admin_save_affiliate_settings", { p_rate: 10, p_min_payout: 50000 });
  await db.query(`update public.profiles set created_at = now() - interval '5 years' where id = $1`, [N3]);
  const o3 = await rpc(N3, "create_order", { p_bundle_id: BUNDLE });
  await fulfill(o3.id, 49000);
  assert.deepEqual((await commissionsOf(U1)).map((c) => c.amount), [9800, 5000, 4900], "transaksi berikutnya dari akun lama tetap berkomisi");
  const o4 = await rpc(N2, "create_order", { p_bundle_id: BUNDLE });
  await fulfill(o4.id, 49000);
  assert.equal((await db.query(`select count(*)::int as n from public.affiliate_commissions`)).rows[0].n, 3, "tanpa perujuk");
  const s = await rpc(U1, "affiliate_summary");
  assert.equal(s.balance, 19700);
  assert.equal(Number(s.referrals), 2);
  assert.equal(Number(s.buyers), 2, "pembeli dihitung per orang");
  assert.equal(Number(s.transactions), 3);
  assert.equal(Number(s.rate), 10);
});
await test("rekening pencairan: tervalidasi, privat (admin pun tidak bisa membaca), wajib sebelum mengajukan", async () => {
  await expectError(rpc(U1, "request_payout", { p_amount: 19700 }), /PAYOUT_ACCOUNT_REQUIRED/);
  const acc = (o) => ({ p_method: "bank", p_provider: "BCA", p_account_number: "123 456 7890", p_account_name: "Budi", ...o });
  await expectError(rpc(U1, "save_payout_account", acc({ p_account_number: "12" })), /INVALID_PAYOUT_ACCOUNT/);
  await expectError(rpc(U1, "save_payout_account", acc({ p_method: "ewallet", p_account_number: "12345678" })), /INVALID_PAYOUT_ACCOUNT/);
  await expectError(rpc(U1, "save_payout_account", acc({ p_method: "pos" })), /INVALID_PAYOUT_ACCOUNT/);
  await rpc(U1, "save_payout_account", acc({ p_method: "ewallet", p_provider: "DANA", p_account_number: "+62 812-3456-7890" }));
  let { rows } = await asUser(U1, (tx) => tx.query(`select method, account_number from public.affiliate_payout_accounts`));
  assert.deepEqual(rows, [{ method: "ewallet", account_number: "081234567890" }]);
  await rpc(U1, "save_payout_account", acc());
  ({ rows } = await asUser(U1, (tx) => tx.query(`select provider, account_number from public.affiliate_payout_accounts`)));
  assert.deepEqual(rows, [{ provider: "BCA", account_number: "1234567890" }], "rekening diperbarui");
  ({ rows } = await asUser(ADMIN, (tx) => tx.query(`select * from public.affiliate_payout_accounts`)));
  assert.equal(rows.length, 0, "admin bisa membaca rekening");
  ({ rows } = await asUser(U2, (tx) => tx.query(`select * from public.affiliate_payout_accounts`)));
  assert.equal(rows.length, 0, "rekening orang lain terlihat");
  await expectError(
    asUser(U1, (tx) => tx.query(`update public.affiliate_payout_accounts set account_name = 'x'`)),
    /permission denied/,
  );
});
await test("pencairan: minimal, maks saldo, satu menunggu; tolak mengembalikan saldo; hanya admin memproses", async () => {
  await expectError(rpc(U1, "request_payout", { p_amount: 19700 }), /PAYOUT_MIN/);
  await rpc(ADMIN, "admin_save_affiliate_settings", { p_rate: 20, p_min_payout: 10000 });
  await expectError(rpc(U1, "request_payout", { p_amount: 20000 }), /PAYOUT_BALANCE/);
  const id = await rpc(U1, "request_payout", { p_amount: 10000 });
  await expectError(rpc(U1, "request_payout", { p_amount: 10000 }), /PAYOUT_PENDING/);
  const pending = (await rpc(ADMIN, "admin_list_payouts", { p_status: "pending" })).payouts[0];
  assert.deepEqual(
    [pending.method, pending.bank_name, pending.account_number, pending.account_name],
    ["bank", "BCA", "1234567890", "Budi"],
    "admin melihat salinan rekening di pengajuan",
  );
  assert.equal((await rpc(U1, "affiliate_summary")).balance, 9700);
  await expectError(rpc(U1, "admin_process_payout", { p_payout_id: id, p_status: "paid" }), /FORBIDDEN/);
  await rpc(ADMIN, "admin_process_payout", { p_payout_id: id, p_status: "rejected", p_note: "rekening salah" });
  await expectError(rpc(ADMIN, "admin_process_payout", { p_payout_id: id, p_status: "paid" }), /PAYOUT_NOT_PENDING/);
  assert.equal((await rpc(U1, "affiliate_summary")).balance, 19700);
  const id2 = await rpc(U1, "request_payout", { p_amount: 19700 });
  await rpc(ADMIN, "admin_process_payout", { p_payout_id: id2, p_status: "paid", p_note: "TRF-1" });
  const s = await rpc(U1, "affiliate_summary");
  assert.equal(s.balance, 0);
  assert.equal(s.paid_total, 19700);
  await expectError(rpc(ADMIN, "admin_record_payout", { p_affiliate_id: U1, p_amount: 1 }), /does not exist/);
  const { rows } = await asUser(U2, (tx) => tx.query(`select id from public.affiliate_payouts`));
  assert.equal(rows.length, 0, "pencairan orang lain terlihat");
  await expectError(
    asUser(U1, (tx) => tx.query(`insert into public.affiliate_commissions (affiliate_id, order_id, order_amount, rate, amount)
      select $1, id, 1, 1, 1000000 from public.orders limit 1`, [U1])),
    /permission denied/,
  );
});
await test("marketing kit: hanya admin yang mengubah, wajib https, kosong = null", async () => {
  const url = async () =>
    (await asUser(U1, (tx) => tx.query(`select marketing_kit_url from public.app_settings`))).rows[0].marketing_kit_url;
  assert.match(await url(), /^https:\/\/drive\.google\.com\//);
  await expectError(rpc(U1, "admin_save_marketing_kit", { p_url: "https://x.test" }), /FORBIDDEN/);
  await expectError(rpc(ADMIN, "admin_save_marketing_kit", { p_url: "javascript:alert(1)" }), /check constraint/);
  await rpc(ADMIN, "admin_save_marketing_kit", { p_url: " https://example.com/kit " });
  assert.equal(await url(), "https://example.com/kit");
  await rpc(ADMIN, "admin_save_marketing_kit", { p_url: "" });
  assert.equal(await url(), null);
});

await test("admin_list_affiliates & admin_list_payouts: hanya admin", async () => {
  const a = await rpc(ADMIN, "admin_list_affiliates");
  const u1 = a.affiliates.find((x) => x.id === U1);
  assert.equal(u1.commission_total, 19700);
  assert.equal(u1.balance, 0);
  assert.deepEqual([u1.buyers, u1.transactions], [2, 3]);
  assert.equal(u1.email, "budi@example.test");
  const p = await rpc(ADMIN, "admin_list_payouts", { p_status: "rejected" });
  assert.equal(p.total, 1);
  await expectError(rpc(U1, "admin_list_affiliates"), /FORBIDDEN/);
  await expectError(rpc(U1, "admin_list_payouts"), /FORBIDDEN/);
});

console.log("\nPembayaran manual & notifikasi");
const notifs = (uid) =>
  asUser(uid, (tx) => tx.query(`select title, href, read_at from public.notifications order by created_at, title`)).then((r) => r.rows);
// Peserta tidak bisa lagi memanggil confirm_payment; dijalankan sebagai pemilik DB atas nama peserta.
const confirmPayment = (uid, id) =>
  as("postgres", uid, (tx) => tx.query(`select public.confirm_payment($1)`, [id]));
await test("confirm_payment → admin_approve_order membuka akses; notifikasi tiap langkah", async () => {
  const before = (await notifs(U1)).length;
  const o = await rpc(U1, "create_order", { p_package_id: FOR_SALE });
  await expectError(rpc(U1, "confirm_payment", { p_order_id: o.id }), /permission denied/);
  await expectError(confirmPayment(U2, o.id), /ORDER_NOT_PENDING/);
  await confirmPayment(U1, o.id);
  await confirmPayment(U1, o.id); // klik ganda: tanpa notifikasi ganda
  const r = await rpc(ADMIN, "admin_list_orders");
  assert.equal(r.orders[0].id, o.id, "yang menunggu verifikasi harus paling atas");
  assert.equal(r.orders[0].awaiting, true);
  assert.ok(r.awaiting >= 1);
  await expectError(rpc(U1, "admin_approve_order", { p_order_id: o.id }), /FORBIDDEN/);
  assert.equal(await rpc(U1, "can_access_package", { p_package_id: FOR_SALE }), false);
  await rpc(ADMIN, "admin_approve_order", { p_order_id: o.id });
  assert.equal(await rpc(U1, "can_access_package", { p_package_id: FOR_SALE }), true);
  const n = (await notifs(U1)).slice(before);
  // Pembelian lunas pertama juga memberi bonus ebook (migrasi 037).
  assert.deepEqual(n.map((x) => x.title).sort(), [
    "Bonus Gratis: Catatan Belajar SKD 2027",
    "Konfirmasi pembayaran diterima", "Pembayaran berhasil diverifikasi", "Pesanan dibuat",
  ]);
  assert.ok(n.filter((x) => !x.title.startsWith("Bonus")).every((x) => x.href === `/bayar/${o.id}`));
  assert.equal((await notifs(U2)).filter((x) => x.href === `/bayar/${o.id}`).length, 0, "notifikasi bocor ke peserta lain");
  await expectError(confirmPayment(U1, o.id), /ORDER_NOT_PENDING/);
});
await test("admin_reject_order: hanya pending; order ditolak tetap bisa diverifikasi belakangan", async () => {
  const o = await rpc(U1, "create_order", { p_bundle_id: BUNDLE });
  await rpc(ADMIN, "admin_reject_order", { p_order_id: o.id });
  await expectError(rpc(ADMIN, "admin_reject_order", { p_order_id: o.id }), /ORDER_NOT_PENDING/);
  await expectError(confirmPayment(U1, o.id), /ORDER_NOT_PENDING/);
  assert.ok((await notifs(U1)).some((x) => x.title === "Pembayaran belum kami terima"));
  assert.notEqual((await rpc(U1, "create_order", { p_bundle_id: BUNDLE })).id, o.id, "order ditolak dipakai ulang");
  await rpc(ADMIN, "admin_approve_order", { p_order_id: o.id });
  assert.equal(await rpc(U1, "can_access_package", { p_package_id: LATER }), true);
});
await test("notifikasi: peserta tidak bisa menulis; mark_notifications_read hanya miliknya", async () => {
  await expectError(
    asUser(U1, (tx) => tx.query(`insert into public.notifications (user_id, title, body) values ($1, 'x', 'y')`, [U1])),
    /permission denied/,
  );
  await rpc(U1, "mark_notifications_read");
  assert.ok((await notifs(U1)).every((x) => x.read_at));
  assert.ok((await notifs(U2)).some((x) => !x.read_at), "notifikasi peserta lain ikut ditandai dibaca");
});

await test("my_notifications: artikel, tryout baru, dan tryout peserta lain; belum dibaca sampai ditandai", async () => {
  const feed = (uid) => asUser(uid, (tx) => tx.query(`select * from public.my_notifications()`)).then((r) => r.rows);
  await rpc(U1, "mark_notifications_read");
  assert.equal(await rpc(U1, "my_unread_count"), 0, "konten lama ikut belum dibaca");
  await db.exec(`
    insert into public.articles (slug, title, body, published_at) values
      ('kabar-terbit', 'Kabar Terbit', 'x', now()), ('kabar-draf', 'Kabar Draf', 'x', null),
      ('kabar-terjadwal', 'Kabar Terjadwal', 'x', now() + interval '1 day');
    insert into public.packages (category_id, slug, title, is_published, is_practice)
      select id, v.slug, v.title, v.pub, v.prac from (select id from public.categories limit 1) c,
        (values ('kabar-tryout', 'Kabar Tryout', false, false), ('kabar-latihan', 'Kabar Latihan', true, true)) v(slug, title, pub, prac);
    insert into public.attempts (user_id, package_id, status, deadline_at, submitted_at, question_order, option_order, score_total)
      select u::uuid, '${DEMO}', 'submitted', now(), now(), '{}', '{}', 321 from unnest(array['${U1}', '${U2}', '${ADMIN}']) u;`);
  assert.ok(!(await feed(U1)).some((n) => n.body === "Kabar Tryout"), "draf diumumkan");
  await db.exec(`update public.packages set is_published = true where slug = 'kabar-tryout'`);
  const fresh = (await feed(U1)).filter((n) => !n.is_read);
  assert.deepEqual(fresh.map((n) => n.href).sort(), ["/artikel/kabar-terbit", `/peringkat/${DEMO}`, "/tryout/kabar-tryout"]);
  assert.match(fresh.find((n) => n.href.startsWith("/peringkat")).body, /321/);
  assert.equal(await rpc(U1, "my_unread_count"), 3);
  await rpc(U1, "mark_notifications_read");
  assert.equal(await rpc(U1, "my_unread_count"), 0);
  assert.ok((await rpc(U2, "my_unread_count")) >= 3, "tanda dibaca bocor ke peserta lain");
  // Ditarik lalu diterbitkan lagi: bukan kabar baru.
  await db.exec(`update public.packages set is_published = false where slug = 'kabar-tryout';
                 update public.packages set is_published = true where slug = 'kabar-tryout'`);
  assert.equal(await rpc(U1, "my_unread_count"), 0);
  await expectError(asAnon((tx) => tx.query(`select * from public.my_notifications()`)), /permission denied/);
  await db.exec(`delete from public.attempts where score_total = 321 and question_order = '{}';
                 delete from public.articles where slug like 'kabar-%'; delete from public.packages where slug like 'kabar-%'`);
});
await test("push admin: hanya admin yang mendaftar; satu klaim per order lunas", async () => {
  const dev = { p_endpoint: "https://push.example/1", p_p256dh: "k", p_auth: "a" };
  await expectError(rpc(U1, "admin_save_push_subscription", dev), /FORBIDDEN/);
  await rpc(ADMIN, "admin_save_push_subscription", dev);
  await rpc(ADMIN, "admin_save_push_subscription", dev); // daftar ulang
  await expectError(asUser(ADMIN, (tx) => tx.query(`select * from public.push_subscriptions`)), /permission denied/);
  const claim = (id) =>
    as("service_role", null, (tx) => tx.query(`select public.claim_paid_order_push($1) as r`, [id])).then((r) => r.rows[0].r);
  const { rows } = await db.query(`
    insert into public.orders (user_id, package_id, amount) values ('${U1}', '${DEMO}', 12000) returning id`);
  const id = rows[0].id;
  assert.equal(await claim(id), null, "order belum lunas ikut dikabarkan");
  await db.query(`update public.orders set status = 'paid', paid_at = now() where id = $1`, [id]);
  await expectError(rpc(ADMIN, "claim_paid_order_push", { p_order_id: id }), /permission denied/);
  const push = await claim(id);
  assert.equal(push.amount, 12000);
  assert.deepEqual(push.devices, [{ endpoint: dev.p_endpoint, p256dh: "k", auth: "a" }]);
  assert.equal(await claim(id), null, "push ganda");
  await rpc(ADMIN, "admin_delete_push_subscription", { p_endpoint: dev.p_endpoint });
  assert.equal((await db.query(`select 1 from public.push_subscriptions`)).rows.length, 0);
  await db.query(`delete from public.orders where id = $1`, [id]);
});

console.log("\nLatihan Materi");
await test("paket latihan awal: 10 soal per subtes dari bank soal, terbit bila cukup", async () => {
  // Blok pengisian di migrasi dilewati saat migrasi (kategori belum ada); jalankan ulang setelah seed.
  const sql = readFileSync(join(migrationsDir, "20261210000017_practice_packages.sql"), "utf8");
  await db.exec(sql.slice(sql.indexOf("do $$")));
  const { rows } = await db.query(`
    select p.slug, p.is_practice, p.is_published, ps.subtest, ps.question_count,
           (select count(*)::int from public.package_questions pq join public.questions q on q.id = pq.question_id
            where pq.package_id = p.id and q.subtest = ps.subtest) as assigned
    from public.packages p join public.package_sections ps on ps.package_id = p.id
    where p.slug like 'latihan-%' order by p.slug`);
  assert.deepEqual(rows.map((r) => r.slug), ["latihan-tiu", "latihan-tkp", "latihan-twk"]);
  for (const r of rows) {
    assert.equal(r.is_practice, true);
    assert.equal(r.question_count, 10);
    assert.equal(r.assigned, 10);
    assert.equal(r.is_published, true);
  }
  await db.exec(sql.slice(sql.indexOf("do $$"))); // idempoten
  const n = await db.query(`select count(*)::int as n from public.packages where slug like 'latihan-%'`);
  assert.equal(n.rows[0].n, 3);
});
await test("latihan tanpa timer: batas waktu 30 hari; tryout biasa tetap sesuai durasi", async () => {
  const pkg = (await db.query(`select id from public.packages where slug = 'latihan-twk'`)).rows[0].id;
  const id = await rpc(U2, "start_attempt", { p_package_id: pkg });
  const { rows } = await db.query(
    `select extract(epoch from deadline_at - started_at)::int as secs from public.attempts where id = $1`, [id]);
  assert.ok(rows[0].secs >= 29 * 86400, "batas waktu latihan terlalu pendek");
  const q = await rpc(U2, "get_attempt_questions", { p_attempt_id: id });
  assert.equal(q.questions.length, 10);
  const demo = await rpc(U2, "start_attempt", { p_package_id: DEMO });
  const d = await db.query(
    `select extract(epoch from a.deadline_at - a.started_at)::int as secs, p.duration_minutes
     from public.attempts a join public.packages p on p.id = a.package_id where a.id = $1`, [demo]);
  assert.equal(d.rows[0].secs, d.rows[0].duration_minutes * 60);
});
await test("admin_list_packages menandai paket latihan", async () => {
  const list = await rpc(ADMIN, "admin_list_packages");
  assert.ok(list.find((p) => p.slug === "latihan-tkp").is_practice);
  assert.equal(list.find((p) => p.id === DEMO).is_practice, false);
});


console.log("\nTryout Akbar (acara)");
const AKBAR = "20000000-0000-4000-8000-0000000000ab";
const PROMO = "20000000-0000-4000-8000-0000000000ac";
const EV = "toakbar-2026";
await test("acara toakbar-2026 terpasang; status publik tanpa data peserta", async () => {
  await db.exec(`
    insert into public.packages (id, category_id, slug, title, is_published)
    values ('${AKBAR}', '10000000-0000-4000-8000-000000000002', 'tryout-akbar-2026', 'Tryout Akbar 2026', true);
    insert into public.package_sections (package_id, subtest, sort_order, question_count, passing_grade)
    select '${AKBAR}', subtest, sort_order, question_count, passing_grade from public.package_sections where package_id = '${DEMO}';
    insert into public.package_questions (package_id, question_id, position)
    select '${AKBAR}', question_id, position from public.package_questions where package_id = '${DEMO}';
    insert into public.packages (id, category_id, slug, title, is_premium, price, is_published)
    values ('${PROMO}', '10000000-0000-4000-8000-000000000002', 'promo-akbar', 'Promo', true, 12000, true);
    update public.events set starts_at = now() + interval '1 day', ends_at = now() + interval '2 days', discount_until = now() + interval '9 days' where id = '${EV}';
  `);
  const st = await asAnon(async (tx) => (await tx.query(`select public.get_event_status($1) as r`, [EV])).rows[0].r);
  assert.deepEqual([st.phase, st.quota, st.registered, st.package_id, st.discount_percent, st.me], ["upcoming", 500, 0, AKBAR, 10, null]);
  assert.equal(await asAnon(async (tx) => (await tx.query(`select public.get_event_status('tidak-ada') as r`)).rows[0].r), null);
  await expectError(asAnon((tx) => tx.query(`select public.register_event($1)`, [EV])), /permission denied/);
});
await test("belum daftar → EVENT_NOT_REGISTERED; daftar idempoten; kuota penuh → EVENT_FULL", async () => {
  await expectError(rpc(U1, "start_attempt", { p_package_id: AKBAR }), /EVENT_NOT_REGISTERED/);
  await db.exec(`update public.events set quota = 1 where id = '${EV}'`);
  await rpc(U1, "register_event", { p_event_id: EV });
  await rpc(U1, "register_event", { p_event_id: EV });
  await expectError(rpc(U2, "register_event", { p_event_id: EV }), /EVENT_FULL/);
  await expectError(rpc(U1, "register_event", { p_event_id: "tidak-ada" }), /EVENT_NOT_FOUND/);
  const me = (await rpc(U1, "get_event_status", { p_event_id: EV })).me;
  assert.deepEqual([me.registered, me.attempt_id, me.discount_percent], [true, null, 0]);
  const { rows } = await asUser(U2, (tx) => tx.query(`select * from public.event_registrations`));
  assert.equal(rows.length, 0, "peserta lain bisa melihat pendaftaran");
  await expectError(
    asUser(U2, (tx) => tx.query(`insert into public.event_registrations (event_id, user_id) values ($1, $2)`, [EV, U2])),
    /permission denied/,
  );
  await db.exec(`update public.events set quota = 500 where id = '${EV}'`);
});
await test("di luar jam acara ditolak; di jam acara bisa mulai, hanya sekali", async () => {
  await expectError(rpc(U1, "start_attempt", { p_package_id: AKBAR }), /EVENT_NOT_OPEN/);
  await db.exec(`update public.events set starts_at = now() - interval '1 hour', ends_at = now() + interval '1 hour' where id = '${EV}'`);
  assert.equal((await rpc(U1, "get_event_status", { p_event_id: EV })).phase, "open");
  const id = await rpc(U1, "start_attempt", { p_package_id: AKBAR });
  assert.equal(await rpc(U1, "start_attempt", { p_package_id: AKBAR }), id, "tidak melanjutkan percobaan berjalan");
  // Jam acara berakhir saat ujian berjalan: tetap bisa dilanjutkan.
  await db.exec(`update public.events set ends_at = now() - interval '1 second' where id = '${EV}'`);
  assert.equal(await rpc(U1, "start_attempt", { p_package_id: AKBAR }), id);
  await db.exec(`update public.events set ends_at = now() + interval '1 hour' where id = '${EV}'`);
  await rpc(U1, "submit_attempt", { p_attempt_id: id });
  await expectError(rpc(U1, "start_attempt", { p_package_id: AKBAR }), /EVENT_ALREADY_DONE/);
  const me = (await rpc(U1, "get_event_status", { p_event_id: EV })).me;
  assert.deepEqual([me.attempt_id, me.attempt_status, me.discount_percent], [id, "submitted", 10]);
  const lb = await rpc(U1, "get_leaderboard", { p_package_id: AKBAR });
  assert.equal(lb.me.rank, 1);
});
await test("diskon 10% otomatis di create_order (paket & bundel) sampai discount_until", async () => {
  const o = await rpc(U1, "create_order", { p_package_id: PROMO });
  assert.deepEqual([o.amount, o.discount_amount], [10800, 1200]);
  const row = (await db.query(`select amount, discount_amount from public.orders where id = $1`, [o.id])).rows[0];
  assert.deepEqual([row.amount, row.discount_amount], [10800, 1200]);
  // Bundel: peserta baru (U1 sudah memiliki bundel dari uji sebelumnya).
  const U3 = "a0000000-0000-4000-8000-0000000000a9";
  await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values ('${U3}', 'dewi@example.test', '{"full_name":"Dewi"}')`);
  await rpc(U3, "register_event", { p_event_id: EV });
  await rpc(U3, "submit_attempt", { p_attempt_id: await rpc(U3, "start_attempt", { p_package_id: AKBAR }) });
  const b = await rpc(U3, "create_order", { p_bundle_id: BUNDLE });
  const price = (await db.query(`select price from public.bundles where id = $1`, [BUNDLE])).rows[0].price;
  assert.deepEqual([b.amount, b.discount_amount], [price - Math.round(price / 10), Math.round(price / 10)]);
  // Peserta yang belum menyelesaikan TO Akbar membayar harga penuh.
  assert.equal((await rpc(U2, "create_order", { p_package_id: PROMO })).amount, 12000);
  await db.exec(`update public.events set discount_until = now() - interval '1 second' where id = '${EV}'`);
  const full = await rpc(U1, "create_order", { p_package_id: PROMO });
  assert.deepEqual([full.amount, full.discount_amount], [12000, 0]);
  assert.notEqual(full.id, o.id, "order berdiskon dipakai ulang setelah diskon berakhir");
  await expectError(rpc(U1, "_event_discount", { p_user_id: U1 }), /permission denied/);
});
await test("pendaftaran ditutup setelah acara berakhir; admin bebas menguji paket acara", async () => {
  await db.exec(`update public.events set starts_at = now() - interval '2 hours', ends_at = now() - interval '1 hour' where id = '${EV}'`);
  await expectError(rpc(U2, "register_event", { p_event_id: EV }), /EVENT_CLOSED/);
  assert.equal((await rpc(U2, "get_event_status", { p_event_id: EV })).phase, "ended");
  assert.ok(await rpc(ADMIN, "start_attempt", { p_package_id: AKBAR }));
});


console.log("\nTryout Akbar: admin");
await test("paket acara ditandai is_event (trigger), paket lain tidak", async () => {
  const { rows } = await db.query(`select id, is_event from public.packages where id in ($1, $2)`, [AKBAR, DEMO]);
  assert.deepEqual(Object.fromEntries(rows.map((r) => [r.id, r.is_event])), { [AKBAR]: true, [DEMO]: false });
});
await test("admin_save_event: hanya admin, validasi jadwal/kuota/diskon, tersimpan", async () => {
  const args = (o = {}) => ({
    p_id: EV, p_starts_at: "2026-12-19T15:00:00+07:00", p_ends_at: "2026-12-19T20:00:00+07:00",
    p_quota: 500, p_discount_percent: 10, p_discount_until: "2026-12-26T23:59:00+07:00", ...o,
  });
  await expectError(rpc(U1, "admin_save_event", args()), /FORBIDDEN/);
  await expectError(rpc(ADMIN, "admin_save_event", args({ p_ends_at: "2026-12-19T14:00:00+07:00" })), /INVALID_EVENT_DATA/);
  await expectError(rpc(ADMIN, "admin_save_event", args({ p_quota: 0 })), /INVALID_EVENT_DATA/);
  await expectError(rpc(ADMIN, "admin_save_event", args({ p_discount_percent: 95 })), /INVALID_EVENT_DATA/);
  await expectError(rpc(ADMIN, "admin_save_event", args({ p_discount_until: "2026-12-19T19:00:00+07:00" })), /INVALID_EVENT_DATA/);
  await expectError(rpc(ADMIN, "admin_save_event", args({ p_id: "tidak-ada" })), /EVENT_NOT_FOUND/);
  // Kuota tidak boleh di bawah jumlah pendaftar (U1 & U3 sudah terdaftar).
  await expectError(rpc(ADMIN, "admin_save_event", args({ p_quota: 1 })), /INVALID_EVENT_DATA/);
  await rpc(ADMIN, "admin_save_event", args({ p_starts_at: "2026-12-20T09:00:00+07:00", p_ends_at: "2026-12-20T12:00:00+07:00", p_quota: 300 }));
  const st = await rpc(U1, "get_event_status", { p_event_id: EV });
  assert.deepEqual([new Date(st.starts_at).toISOString(), new Date(st.ends_at).toISOString(), st.quota],
    ["2026-12-20T02:00:00.000Z", "2026-12-20T05:00:00.000Z", 300]);
  // Tanpa diskon: batas berlaku dikosongkan.
  await rpc(ADMIN, "admin_save_event", args({ p_discount_percent: 0, p_discount_until: null }));
  assert.deepEqual([(await rpc(U1, "get_event_status", { p_event_id: EV })).discount_until], [null]);
});
await test("admin_create_event_package: paket SKD dari bank soal, terbit bila lengkap, idempoten", async () => {
  await db.exec(`insert into public.events (id, title, package_slug, starts_at, ends_at, quota, series)
                 values ('akbar-uji', 'Akbar Uji', 'akbar-uji', now() + interval '1 day', now() + interval '2 days', 100, 'uji')`);
  await expectError(rpc(U1, "admin_create_event_package", { p_event_id: "akbar-uji" }), /FORBIDDEN/);
  // Isi otomatis hanya memakai soal yang belum dipasang di paket mana pun (migrasi 045):
  // siapkan salinan 110 soal demo sebagai bank khusus acara.
  await db.exec(`
    create temp table salinan as
      select pq.question_id as old_id, gen_random_uuid() as new_id
      from public.package_questions pq where pq.package_id = '${DEMO}';
    insert into public.questions (id, subtest, topic_id, body, explanation, difficulty)
      select s.new_id, q.subtest, q.topic_id, q.body || ' (acara)', q.explanation, q.difficulty
      from salinan s join public.questions q on q.id = s.old_id;
    insert into public.question_options (question_id, label, body, is_correct, weight)
      select s.new_id, o.label, o.body, o.is_correct, o.weight
      from salinan s join public.question_options o on o.question_id = s.old_id;
    drop table salinan;
  `);
  const r = await rpc(ADMIN, "admin_create_event_package", { p_event_id: "akbar-uji" });
  assert.deepEqual([r.created, r.added, r.published], [true, 110, true]);
  const { rows } = await db.query(
    `select p.title, p.is_event, p.is_premium, p.is_published, p.duration_minutes,
            (select string_agg(subtest || ':' || question_count, ',' order by sort_order) from public.package_sections where package_id = p.id) as secs,
            (select count(*)::int from public.package_questions where package_id = p.id) as n
     from public.packages p where p.id = $1`, [r.id]);
  assert.deepEqual(rows[0], { title: "Akbar Uji", is_event: true, is_premium: false, is_published: true,
    duration_minutes: 100, secs: "TWK:30,TIU:35,TKP:45", n: 110 });
  const again = await rpc(ADMIN, "admin_create_event_package", { p_event_id: "akbar-uji" });
  assert.deepEqual([again.id, again.created], [r.id, false]);
  await expectError(rpc(ADMIN, "admin_create_event_package", { p_event_id: "tidak-ada" }), /EVENT_NOT_FOUND/);
});

console.log("\nIklan pop up");
await test("popups: publik hanya membaca yang aktif, hanya admin yang menulis, URL berbahaya ditolak", async () => {
  const seed = (await asAnon((tx) => tx.query(`select link_url, ends_at from public.popups`))).rows;
  assert.equal(seed.length, 1);
  assert.equal(seed[0].link_url, "/toakbar");
  assert.equal(new Date(seed[0].ends_at).toISOString(), "2026-12-19T13:00:00.000Z");
  const ins = (uid, link) => asUser(uid, (tx) =>
    tx.query(`insert into public.popups (title, image_url, link_url, is_active) values ('Promo', '/images/x.jpg', $1, false)`, [link]));
  await expectError(ins(U1, "/x"), /row-level security/);
  await expectError(ins(ADMIN, "javascript:alert(1)"), /check constraint/);
  await expectError(ins(ADMIN, "//evil.test"), /check constraint/);
  await ins(ADMIN, "https://example.test/promo");
  const count = async (run) => (await run((tx) => tx.query(`select id from public.popups`))).rows.length;
  assert.equal(await count(asAnon), 1);
  assert.equal(await count((fn) => asUser(U1, fn)), 1);
  assert.equal(await count((fn) => asUser(ADMIN, fn)), 2);
});

console.log("\nPaket Hemat Tryout");
await test("paket hemat: hanya isi saat membeli; isi diganti tidak menambah akses pembeli lama", async () => {
  const HEMAT = "30000000-0000-4000-8000-000000000002";
  const H = "a0000000-0000-4000-8000-0000000000b1";
  await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values ('${H}', 'eka@example.test', '{"full_name":"Eka"}')`);
  const save = (ids) => saveBundle(ADMIN, HEMAT, 35000, ids);
  const can = (id) => rpc(H, "can_access_package", { p_package_id: id });
  await expectError(rpc(H, "create_order", { p_bundle_id: HEMAT }), /NOT_FOR_SALE/); // kosong
  await save([PREMIUM, FOR_SALE]);
  const o = await rpc(H, "create_order", { p_bundle_id: HEMAT });
  assert.deepEqual([o.amount, o.title], [35000, "Paket Hemat Tryout"]);
  // Perujuk mendapat komisi 20% seperti Paket TryOut.
  await rpc(ADMIN, "admin_save_affiliate_settings", { p_rate: 20, p_min_payout: 50000 });
  await db.query(`update public.profiles set referred_by = $1 where id = $2`, [U1, H]);
  await fulfill(o.id, 35000);
  const com = (await db.query(`select affiliate_id, amount from public.affiliate_commissions where order_id = $1`, [o.id])).rows;
  assert.deepEqual(com, [{ affiliate_id: U1, amount: 7000 }]);
  assert.deepEqual([await can(PREMIUM), await can(FOR_SALE), await can(LATER)], [true, true, false]);
  await expectError(rpc(H, "create_order", { p_bundle_id: HEMAT }), /ALREADY_OWNED/);
  await save([PREMIUM, LATER]);
  assert.equal(await can(LATER), false, "pembeli lama mendapat tryout tambahan gratis");
  assert.equal(await can(FOR_SALE), true, "akses pembeli lama hilang");
  assert.ok((await rpc(H, "create_order", { p_bundle_id: HEMAT })).id, "isi baru tidak bisa dibeli");
  // Masih bisa naik ke Paket TryOut.
  assert.equal((await rpc(H, "create_order", { p_bundle_id: BUNDLE })).amount, 49000);
});

await test("bundel + Tryout Akbar: pembeli otomatis terdaftar, kuota penuh tidak menolak, acara berakhir dilewati", async () => {
  const HEMAT = "30000000-0000-4000-8000-000000000002";
  const B = ["a0000000-0000-4000-8000-0000000000c1", "a0000000-0000-4000-8000-0000000000c2"];
  await db.exec(`
    insert into auth.users (id, email) values ('${B[0]}', 'c1@example.test'), ('${B[1]}', 'c2@example.test');
    insert into public.events (id, title, package_slug, starts_at, ends_at, quota, series, batch_number) values
      ('hemat-nanti', 'Nanti', 'hemat-nanti', now() + interval '1 day', now() + interval '2 days', 1, 'uji', 11),
      ('hemat-lewat', 'Lewat', 'hemat-lewat', now() - interval '2 days', now() - interval '1 day', 9, 'uji', 12),
      ('hemat-lain', 'Lain', 'hemat-lain', now() + interval '1 day', now() + interval '2 days', 9, 'uji', 13);`);
  const save = (uid, events) => rpc(uid, "admin_save_bundle", {
    p_bundle_id: HEMAT, p_title: "Paket Hemat Tryout", p_description: "", p_price: 35000, p_package_ids: [PREMIUM], p_event_ids: events });
  const chosen = async () => (await asAnon((tx) =>
    tx.query(`select event_id from public.bundle_events where bundle_id = $1 order by 1`, [HEMAT]))).rows.map((r) => r.event_id);
  const regs = async (uid) => (await db.query(
    `select event_id from public.event_registrations where user_id = $1 order by 1`, [uid])).rows.map((r) => r.event_id);
  const buy = async (uid) => {
    const o = await rpc(uid, "create_order", { p_bundle_id: HEMAT });
    assert.deepEqual(await regs(uid), [], "terdaftar sebelum membayar");
    await fulfill(o.id, o.amount);
    await fulfill(o.id, o.amount); // webhook ganda
  };
  await expectError(save(U1, ["hemat-nanti"]), /FORBIDDEN/);
  await expectError(asUser(U1, (tx) => tx.query(`insert into public.bundle_events values ($1, 'hemat-lain')`, [HEMAT])), /permission denied/);
  await save(ADMIN, ["hemat-nanti", "hemat-lewat"]);
  await saveBundle(ADMIN, HEMAT, 35000, [PREMIUM]); // tanpa p_event_ids: pilihan tetap
  assert.deepEqual(await chosen(), ["hemat-lewat", "hemat-nanti"]);
  await buy(B[0]);
  await buy(B[1]); // kuota 1 sudah penuh
  assert.deepEqual([await regs(B[0]), await regs(B[1])], [["hemat-nanti"], ["hemat-nanti"]]);
  assert.equal((await db.query(`select quota from public.events where id = 'hemat-nanti'`)).rows[0].quota, 2);
  await save(ADMIN, []);
  assert.deepEqual(await chosen(), []);
  assert.deepEqual(await regs(B[0]), ["hemat-nanti"], "pendaftaran pembeli lama hilang");
});

await test("Tryout Akbar khusus pembeli bundel: daftar gratis ditolak, pembeli masuk, batch berikutnya mewarisi", async () => {
  const HEMAT = "30000000-0000-4000-8000-000000000002";
  const [OLD, FREE, FULL] = [1, 2, 3].map((n) => `a0000000-0000-4000-8000-0000000e0${n}00`);
  await db.exec(`
    insert into auth.users (id, email) values ('${OLD}', 'd1@example.test'), ('${FREE}', 'd2@example.test'), ('${FULL}', 'd3@example.test');
    insert into public.events (id, title, package_slug, starts_at, ends_at, quota, series, batch_number) values
      ('khusus', 'Khusus', 'khusus', now() + interval '1 day', now() + interval '2 days', 1, 'uji', 21);
    insert into public.package_access (user_id, package_id) values ('${FULL}', '${PREMIUM}');`);
  const reg = (uid) => rpc(uid, "register_event", { p_event_id: "khusus" });
  const isIn = async (uid) => (await rpc(uid, "get_event_status", { p_event_id: "khusus" })).me.registered;
  const order = (uid) => rpc(uid, "create_order", { p_bundle_id: HEMAT });
  const link = (events) => rpc(ADMIN, "admin_save_bundle", {
    p_bundle_id: HEMAT, p_title: "Paket Hemat Tryout", p_description: "", p_price: 35000, p_package_ids: [PREMIUM], p_event_ids: events });
  const old = await order(OLD);
  await fulfill(old.id, old.amount); // membeli sebelum acara dihubungkan
  await expectError(order(FULL), /ALREADY_OWNED/); // isi sudah terbuka, belum ada acara

  const at = (h) => new Date(Date.now() + h * 3600e3).toISOString();
  const settings = { p_id: "khusus", p_starts_at: at(24), p_ends_at: at(48), p_quota: 1, p_discount_percent: 0, p_discount_until: null };
  await rpc(ADMIN, "admin_save_event", { ...settings, p_bundle_only: true });
  await rpc(ADMIN, "admin_save_event", settings); // tanpa p_bundle_only: tidak berubah
  await expectError(reg(OLD), /EVENT_BUNDLE_REQUIRED/); // belum ada bundel terhubung
  await link(["khusus"]);

  await expectError(reg(FREE), /EVENT_BUNDLE_REQUIRED/);
  const pending = await order(FREE);
  await expectError(reg(FREE), /EVENT_BUNDLE_REQUIRED/); // pesanan belum lunas
  await fulfill(pending.id, pending.amount);
  assert.equal(await isIn(FREE), true);
  await expectError(order(OLD), /ALREADY_OWNED/);
  await reg(OLD); // pembeli lama cukup mendaftar, walau kuota 1 sudah penuh
  assert.equal(await isIn(OLD), true);
  const full = await order(FULL); // isi sudah terbuka, tetapi perlu bundel untuk ikut
  await fulfill(full.id, full.amount);
  assert.equal(await isIn(FULL), true);

  const last = (await db.query(`select id from public.events where series = 'toakbar' order by batch_number desc limit 1`)).rows[0].id;
  await db.query(`update public.events set bundle_only = true where id = $1`, [last]);
  await link([last]);
  const next = await rpc(ADMIN, "admin_create_next_toakbar_batch");
  const { rows } = await db.query(
    `select e.bundle_only, be.bundle_id from public.events e join public.bundle_events be on be.event_id = e.id where e.id = $1`, [next.id]);
  assert.deepEqual(rows, [{ bundle_only: true, bundle_id: HEMAT }]);
  await db.query(`delete from public.events where id = $1`, [next.id]);
  await db.query(`update public.events set bundle_only = false where id = $1`, [last]);
  await link([]);
});

console.log("\nMedia Sosial");
await test("admin_save_social_links: hanya admin, wajib https, kosong = null, dibaca anon", async () => {
  await expectError(
    rpc(U1, "admin_save_social_links", {
      p_whatsapp: "https://whatsapp.com/channel/test",
      p_instagram: "",
      p_facebook: "",
      p_threads: "",
    }),
    /FORBIDDEN/,
  );
  await expectError(
    rpc(ADMIN, "admin_save_social_links", {
      p_whatsapp: "http://whatsapp.com/channel/test",
      p_instagram: "",
      p_facebook: "",
      p_threads: "",
    }),
    /social_whatsapp/,
  );
  await rpc(ADMIN, "admin_save_social_links", {
    p_whatsapp: "https://whatsapp.com/channel/baru",
    p_instagram: "https://www.instagram.com/ayoasn.id",
    p_facebook: "",
    p_threads: "https://www.threads.com/@ayoasn.id",
  });
  const row = await asAnon(async (tx) =>
    (await tx.query(`select social_whatsapp, social_instagram, social_facebook, social_threads from public.app_settings`)).rows[0],
  );
  assert.deepEqual(row, {
    social_whatsapp: "https://whatsapp.com/channel/baru",
    social_instagram: "https://www.instagram.com/ayoasn.id",
    social_facebook: null,
    social_threads: "https://www.threads.com/@ayoasn.id",
  });
});

console.log("\nVoucher dari game");
const GAMER = "a0000000-0000-4000-8000-0000000000d1"; // akun Google
const MAILER = "a0000000-0000-4000-8000-0000000000d2"; // email dan password saja
await db.exec(`
  insert into auth.users (id, email) values ('${GAMER}', 'gamer@example.test'), ('${MAILER}', 'mailer@example.test');
  insert into auth.identities (user_id, provider) values
    ('${GAMER}', 'google'), ('${MAILER}', 'email'), ('${U1}', 'google');
`);
/** Voucher terbit persis seperti di game: role game_server menulis ke game.vouchers. */
async function issueGameVoucher(uid, code, percent) {
  const session = (await db.query(`insert into game.sessions (user_id, status, end_reason, hearts, place_total, config, started_at, last_activity_at, ended_at)
    select $1, 'ended', 'completed', 7, 55, to_jsonb(c), now(), now(), now() from game.config c returning id`, [uid])).rows[0].id;
  await as("game_server", null, (tx) => tx.query(`
    insert into game.vouchers (user_id, session_id, code, discount_percent, max_discount, min_transaction, issued_at, expires_at)
    values ($1, $2, $3, $4, 26950, 5000, now(), now() + interval '24 hours')`, [uid, session, code, percent]));
}
const applyV = (uid, order, code) => rpc(uid, "apply_order_voucher", { p_order_id: order, p_code: code });
const removeV = (uid, order) => rpc(uid, "remove_order_voucher", { p_order_id: order });
const orderRow = async (id) => (await db.query(`select * from public.orders where id = $1`, [id])).rows[0];
const gameUsedAt = async (code) => (await db.query(`select used_at from game.vouchers where code = $1`, [code])).rows[0].used_at;
const setPrice = (price) => db.query(`update public.packages set price = $1 where id = $2`, [price, FOR_SALE]);
const V = "MEOWIGAME-AAAA2222";
let gBundle, gPack;
await test("voucher game tersalin otomatis, hanya terlihat pemiliknya", async () => {
  await issueGameVoucher(GAMER, V, 55);
  const v = (await db.query(`select * from public.vouchers where code = $1`, [V])).rows[0];
  assert.deepEqual([v.user_id, v.discount_value, v.max_discount, v.min_transaction, v.is_public], [GAMER, 55, 26950, 5000, false]);
  assert.equal(v.ends_at - v.starts_at, 86_400_000);
  const seen = async (uid) => (await asUser(uid, (tx) => tx.query(`select 1 from public.vouchers where code = $1`, [V]))).rows.length;
  assert.deepEqual([await seen(GAMER), await seen(MAILER), await seen(ADMIN)], [1, 0, 1]);
  await db.query(`update public.vouchers set is_public = true where code = $1`, [V]);
  assert.equal(await seen(MAILER), 0, "voucher pribadi yang dijadikan publik terlihat orang lain");
});
await test("voucher game terbit: pemilik mendapat satu notifikasi, migrasi aman dijalankan ulang", async () => {
  const mine = async (uid) => (await asUser(uid, (tx) => tx.query(`select * from public.my_notifications()`))).rows.filter((n) => n.body.includes(V));
  const [n, ...rest] = await mine(GAMER);
  assert.equal(rest.length, 0);
  assert.match(n.title, /diskon 55% dari Meowi Quest/);
  assert.match(n.body, /sampai \d{2}\/\d{2}\/\d{4} \d{2}\.\d{2} WIB/);
  assert.equal(n.href, "/dashboard");
  assert.equal((await mine(MAILER)).length, 0);

  const sql = readFileSync(join(migrationsDir, "20261226000056_game_voucher_notification.sql"), "utf8");
  await db.exec(sql);
  assert.equal((await mine(GAMER)).length, 1);
  await db.query(`delete from public.notifications where body like '%' || $1 || '%'`, [V]);
  await db.exec(sql); // voucher yang terbit sebelum migrasi ini dipasang
  assert.equal((await mine(GAMER)).length, 1);
});
await test("ditolak: akun lain, tanpa Google, kedaluwarsa, di bawah minimal, ada promo, tautan bayar terbuka", async () => {
  const other = await rpc(MAILER, "create_order", { p_package_id: FOR_SALE });
  await expectError(applyV(MAILER, other.id, V), /^VOUCHER_INVALID$/);
  await issueGameVoucher(MAILER, "MEOWIGAME-BBBB2222", 30);
  await expectError(applyV(MAILER, other.id, "MEOWIGAME-BBBB2222"), /VOUCHER_NEEDS_GOOGLE/);

  gPack = (await rpc(GAMER, "create_order", { p_package_id: FOR_SALE })).id;
  await db.query(`update public.vouchers set starts_at = now() - interval '25 hours', ends_at = now() - interval '1 second' where code = $1`, [V]);
  await expectError(applyV(GAMER, gPack, V), /VOUCHER_INVALID/);
  await db.query(`update public.vouchers set ends_at = now() + interval '1 hour' where code = $1`, [V]);

  await setPrice(4999);
  const cheap = await rpc(GAMER, "create_order", { p_package_id: FOR_SALE });
  await expectError(applyV(GAMER, cheap.id, V), /VOUCHER_MIN_TRANSACTION/);
  await setPrice(25000);

  await db.exec(`update public.app_settings set flash_sale_active = true, flash_sale_discount_percent = 10, flash_sale_ends_at = now() + interval '1 hour'`);
  const sale = await rpc(GAMER, "create_order", { p_package_id: FOR_SALE });
  await db.exec(`update public.app_settings set flash_sale_active = false, flash_sale_discount_percent = 0, flash_sale_ends_at = null`);
  assert.equal(sale.amount, 22500);
  await expectError(applyV(GAMER, sale.id, V), /VOUCHER_NOT_COMBINABLE/);

  await db.query(`update public.orders set mayar_id = 'uji-1' where id = $1`, [gPack]);
  await expectError(applyV(GAMER, gPack, V), /PAYMENT_LINK_OPEN/);
  await expectError(removeV(GAMER, gPack), /PAYMENT_LINK_OPEN/);
  await db.query(`update public.orders set mayar_id = null where id = $1`, [gPack]);
  assert.equal((await orderRow(gPack)).amount, 25000);
});
await test("potongan tepat, dibatasi Rp26.950, dan hanya menempel di satu order", async () => {
  gBundle = (await rpc(GAMER, "create_order", { p_bundle_id: BUNDLE })).id;
  assert.equal((await applyV(GAMER, gBundle, V)).amount, 49000 - 26950); // tepat 55%
  assert.equal((await applyV(GAMER, gBundle, V)).amount, 49000 - 26950, "dipasang dua kali memotong dua kali");
  await expectError(applyV(GAMER, gPack, V), /VOUCHER_IN_USE/);
  await removeV(GAMER, gBundle);
  assert.equal((await orderRow(gBundle)).amount, 49000);
  assert.equal((await applyV(GAMER, gPack, V)).amount, 11250);
  await removeV(GAMER, gPack);

  await setPrice(100000);
  const big = await rpc(GAMER, "create_order", { p_package_id: FOR_SALE });
  await setPrice(25000);
  assert.equal((await applyV(GAMER, big.id, V)).amount, 100000 - 26950);
  // Ditolak admin: voucher bebas lagi, kecuali tautan bayarnya masih ada.
  await rpc(ADMIN, "admin_reject_order", { p_order_id: big.id });
  await db.query(`update public.orders set mayar_id = 'uji-2' where id = $1`, [big.id]);
  await expectError(applyV(GAMER, gBundle, V), /VOUCHER_IN_USE/);
  await db.query(`update public.orders set mayar_id = null where id = $1`, [big.id]);
  await applyV(GAMER, gBundle, V);
});
await test("lunas (webhook atau disetujui admin) menandai voucher terpakai di dua tempat", async () => {
  assert.equal(await gameUsedAt(V), null);
  await fulfill(gBundle, 49000 - 26950);
  assert.ok(await gameUsedAt(V));
  assert.equal((await db.query(`select is_active from public.vouchers where code = $1`, [V])).rows[0].is_active, false);
  await expectError(applyV(GAMER, gPack, V), /VOUCHER_INVALID/);
  await db.query(`update public.vouchers set is_active = true where code = $1`, [V]);
  await expectError(applyV(GAMER, gPack, V), /VOUCHER_IN_USE/); // diaktifkan lagi pun tetap sekali pakai

  // Pengguna email masuk dengan Google, lalu ordernya dilunasi lewat persetujuan admin.
  await db.query(`insert into auth.identities (user_id, provider) values ($1, 'google')`, [MAILER]);
  const o = (await rpc(MAILER, "create_order", { p_package_id: FOR_SALE })).id;
  assert.equal((await applyV(MAILER, o, "MEOWIGAME-BBBB2222")).amount, 17500);
  await rpc(ADMIN, "admin_approve_order", { p_order_id: o });
  assert.ok(await gameUsedAt("MEOWIGAME-BBBB2222"));
});
await test("voucher biasa tetap seperti semula: dipakai banyak orang, tanpa Google, tetap aktif", async () => {
  await db.query(`insert into public.vouchers (code, discount_type, discount_value, ends_at) values ('BIASA10', 'percent', 10, now() + interval '1 day')`);
  const users = ["a0000000-0000-4000-8000-0000000000d3", "a0000000-0000-4000-8000-0000000000d4"];
  for (const u of users) {
    await db.query(`insert into auth.users (id, email) values ($1, $2)`, [u, `${u.slice(-2)}@example.test`]);
    const o = (await rpc(u, "create_order", { p_package_id: FOR_SALE })).id;
    assert.equal((await applyV(u, o, "biasa10")).amount, 22500);
    await fulfill(o, 22500);
  }
  assert.equal((await db.query(`select is_active from public.vouchers where code = 'BIASA10'`)).rows[0].is_active, true);
});

console.log("\nPemantauan game");
await test("admin melihat siapa yang bermain; peserta dan pengunjung ditolak", async () => {
  await db.query(`delete from game.vouchers`);
  await db.query(`delete from game.sessions`);
  const add = async (uid, status, minutes) => (await db.query(`
    insert into game.sessions (user_id, status, end_reason, ended_at, coins, hearts, place_total, config, started_at, last_activity_at)
    select $1, $2, case when $2 = 'ended' then 'hearts' end, case when $2 = 'ended' then now() end, 20, 6, 55, to_jsonb(c),
           now() - $3 * interval '1 minute', now() - $3 * interval '1 minute' from game.config c returning id`, [uid, status, minutes])).rows[0].id;
  const live = await add(U1, "active", 4);
  const idle = await add(U2, "active", 6);
  const ended = await add(GAMER, "ended", 0);
  const old = await add(GAMER, "ended", 60 * 48);
  const places = (await db.query(`select id from game.places order by id limit 3`)).rows;
  for (const [i, status] of ["correct", "void", "active"].entries()) {
    await db.query(`insert into game.attempts (session_id, user_id, place_id, question_id, status, opened_at, load_deadline_at, deadline_at, settled_at)
      values ($1, $2, $3, gen_random_uuid(), $4, now(), now(), now(), case when $4 <> 'active' then now() end)`, [live, U1, places[i].id, status]);
  }
  const r = await rpc(ADMIN, "admin_game_players");
  assert.deepEqual(r.sessions.map((s) => [s.id, s.playing, s.end_reason]), [
    [ended, false, "hearts"], [live, true, null], [idle, false, null], [old, false, "hearts"],
  ]);
  const s = r.sessions[1];
  assert.deepEqual([s.email, s.coins, s.hearts, s.answered, s.place_total], ["budi@example.test", 20, 6, 1, 55]);
  const today = (await db.query(`select count(*)::int as n, count(distinct user_id)::int as p from game.sessions
    where (started_at at time zone 'Asia/Jakarta')::date = (now() at time zone 'Asia/Jakarta')::date`)).rows[0];
  assert.deepEqual([r.today_sessions, r.today_players], [today.n, today.p]);
  await expectError(rpc(U1, "admin_game_players"), /FORBIDDEN/);
  await expectError(asAnon((tx) => tx.query(`select public.admin_game_players()`)), /permission denied/);
});

console.log("\nKeamanan");
await test("semua tabel ber-RLS; anon/authenticated tanpa TRUNCATE dkk.", async () => {
  const { rows } = await db.query(`
    select c.relname, c.relrowsecurity as rls,
           has_table_privilege('anon', c.oid, 'TRUNCATE, TRIGGER, REFERENCES, MAINTAIN')
             or has_table_privilege('authenticated', c.oid, 'TRUNCATE, TRIGGER, REFERENCES, MAINTAIN') as extra,
           has_table_privilege('anon', c.oid, 'INSERT, UPDATE, DELETE') as anon_write
    from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')`);
  assert.ok(rows.length > 20);
  assert.deepEqual(rows.filter((r) => !r.rls || r.extra || r.anon_write), []);
  await expectError(asAnon((tx) => tx.query(`truncate public.packages cascade`)), /permission denied/);
  await expectError(asUser(U1, (tx) => tx.query(`truncate public.orders cascade`)), /permission denied/);
  await expectError(asUser(U1, (tx) => tx.query(`delete from public.orders`)), /permission denied/);
  // Tabel yang dibuat migrasi berikutnya juga aman.
  await db.exec(`create table public._uji (id int)`);
  await expectError(asAnon((tx) => tx.query(`truncate public._uji`)), /permission denied/);
  await db.exec(`drop table public._uji`);
});
await test("fungsi: daftar publik tetap, internal tertutup, search_path terkunci, tanpa SQL dinamis", async () => {
  const { rows } = await db.query(`
    select p.proname as name, p.prosrc as src, coalesce(p.proconfig::text, '') as cfg,
           has_function_privilege('anon', p.oid, 'execute') as anon,
           has_function_privilege('authenticated', p.oid, 'execute') as auth
    from pg_proc p where p.pronamespace = 'public'::regnamespace`);
  const names = (list) => list.map((r) => r.name).sort();
  assert.deepEqual(names(rows.filter((r) => r.anon)), [
    "get_event_status", "get_leaderboard", "is_admin", "public_recent_activity",
  ]);
  assert.deepEqual(names(rows.filter((r) => r.auth && (r.name.startsWith("_") || r.name === "fulfill_order"))), []);
  assert.deepEqual(names(rows.filter((r) => !r.cfg.includes("search_path="))), []);
  assert.deepEqual(names(rows.filter((r) => /\bexecute\b/i.test(r.src))), []);
  assert.deepEqual(names(rows.filter((r) => r.name.startsWith("admin_") && !r.src.includes("is_admin()"))), []);
});
await test("payload SQL injection diperlakukan sebagai teks biasa", async () => {
  const count = async () => (await db.query(`select count(*)::int as n from public.profiles`)).rows[0].n;
  const before = await count();
  for (const p of ["'; drop table public.profiles; --", "' or '1'='1", "%' union select * from auth.users --"]) {
    assert.equal((await rpc(ADMIN, "admin_list_users", { p_search: p })).total, 0);
    await rpc(ADMIN, "admin_list_orders", { p_search: p });
    await rpc(ADMIN, "admin_list_affiliates", { p_search: p });
    assert.equal(await rpc(U2, "claim_referral", { p_code: p }), false);
    await asUser(U2, (tx) => tx.query(`update public.profiles set full_name = $1 where id = $2`, [p, U2]));
    assert.equal((await db.query(`select full_name from public.profiles where id = $1`, [U2])).rows[0].full_name, p);
  }
  assert.equal(await count(), before);
});

console.log("\nAdmin: unduh & ganti bank soal massal");
{
  const exportBank = () => rpc(ADMIN, "admin_export_questions");
  const toRows = (questions) => questions.map((q, i) => ({ row: i + 2, ...q }));
  const replace = (rows, over = {}, uid = ADMIN) =>
    rpc(uid, "admin_replace_question_bank", { p_rows: JSON.stringify(rows), p_commit: true, ...over });
  // Sidik jari seluruh isi bank soal, untuk membuktikan "tidak ada yang berubah".
  const snapshot = async () => (await db.query(`
    select md5(coalesce((select string_agg(q::text, '|' order by q.id) from public.questions q), '')
      || coalesce((select string_agg(o::text, '|' order by o.id) from public.question_options o), '')
      || coalesce((select string_agg(pq::text, '|' order by pq.package_id, pq.question_id) from public.package_questions pq), '')
      || coalesce((select string_agg(t::text, '|' order by t.id) from public.topics t), '')) as h`)).rows[0].h;
  const newPkg = (slug, twkCount) => rpc(ADMIN, "admin_save_package", {
    p_id: null,
    p_data: JSON.stringify({
      category_id: "10000000-0000-4000-8000-000000000001", slug, title: `Paket ${slug}`,
      sections: [{ subtest: "TWK", question_count: twkCount, passing_grade: 5 }],
    }),
  });
  const inPkg = async (pkg) => (await db.query(
    `select q.id, q.body from public.package_questions pq join public.questions q on q.id = pq.question_id
     where pq.package_id = $1 order by pq.position`, [pkg])).rows;
  const only = (r) => ({ inserted: r.inserted, updated: r.updated, unchanged: r.unchanged, attached: r.attached, detached: r.detached, removed: r.removed });

  await test("hanya admin yang bisa mengunduh & mengganti", async () => {
    await expectError(rpc(U1, "admin_export_questions"), /FORBIDDEN/);
    await expectError(replace([twk()], {}, U1), /FORBIDDEN/);
    await expectError(asAnon((tx) => tx.query(`select public.admin_export_questions()`)), /permission denied/);
  });

  await test("unduh lalu unggah tanpa revisi: tidak ada satu pun data yang berubah", async () => {
    const bank = await exportBank();
    assert.equal(bank.questions.length, await countQ());
    const links = (await db.query(`select count(*)::int as n from public.package_questions`)).rows[0].n;
    assert.equal(bank.questions.reduce((s, q) => s + q.package_ids.length, 0), links);
    const before = await snapshot();
    const res = await replace(toRows(bank.questions), { p_exported_at: bank.exported_at });
    assert.deepEqual(only(res), { inserted: 0, updated: 0, unchanged: bank.questions.length, attached: 0, detached: 0, removed: 0 });
    assert.deepEqual([res.stale, res.topics_created], [0, 0]);
    assert.equal(await snapshot(), before);
  });

  // Paket X: q1 (dikerjakan U1), q2 (dikerjakan U1), q3 belum pernah dikerjakan. Paket Y: q3 & q4.
  const X = await newPkg("bank-x", 2);
  const Y = await newPkg("bank-y", 2);
  const ids = [];
  for (const n of [1, 2, 3, 4]) ids.push(await saveQ(ADMIN, null, twk({ body: `Bank massal ${n}` })));
  const [q1, q2, q3, q4] = ids;
  await rpc(ADMIN, "admin_add_package_questions", { p_package_id: X, p_question_ids: [q1, q2, q3] });
  await rpc(ADMIN, "admin_add_package_questions", { p_package_id: Y, p_question_ids: [q3, q4] });
  await db.query(`update public.packages set is_published = true where id = any($1)`, [[X, Y]]);
  await db.query(`update public.app_settings set tryout_hold = false`);
  const att = await rpc(U1, "start_attempt", { p_package_id: X });
  const paper = await rpc(U1, "get_attempt_questions", { p_attempt_id: att });
  assert.deepEqual(paper.questions.map((q) => q.id), [q1, q2]);
  await rpc(U1, "save_answer", { p_attempt_id: att, p_question_id: q2, p_option_id: paper.questions[1].options[1].id, p_is_doubtful: false });
  await rpc(U1, "submit_attempt", { p_attempt_id: att });

  const mine = async () => {
    const bank = await exportBank();
    return { bank, rows: toRows(bank.questions.filter((q) => ids.includes(q.id))) };
  };

  await test("pratinjau melaporkan hasil sebenarnya tanpa mengubah apa pun", async () => {
    const { bank, rows } = await mine();
    // q1 direvisi, q2 dihapus dari file, q3 hanya tersisa di Y, q4 dihapus, satu soal baru untuk X.
    const revised = [
      { ...rows.find((r) => r.id === q1), body: "Bank massal 1 (revisi)", topic: "Topik Massal Baru" },
      { ...rows.find((r) => r.id === q3), package_ids: [Y] },
      { row: 9, package_ids: [X], ...twk({ body: "Bank massal baru" }) },
    ];
    const before = await snapshot();
    const seen = await replace(revised, { p_commit: false, p_exported_at: bank.exported_at });
    assert.equal(await snapshot(), before, "pratinjau tidak boleh menulis");
    assert.deepEqual(only(seen), { inserted: 1, updated: 1, unchanged: 1, attached: 1, detached: 3, removed: 2 });
    assert.deepEqual([seen.archived, seen.deleted, seen.history_changed, seen.stale, seen.topics_created], [1, 1, 1, 0, 1]);
    assert.deepEqual(seen.packages.map((p) => [p.id, p.before, p.after, p.sections[0].assigned]), [[X, 3, 2, 2], [Y, 2, 1, 1]]);
    assert.ok(seen.untouched.length > 0 && !seen.untouched.includes("Paket bank-x"));

    // Data berubah di antara pratinjau & simpan → dibatalkan seluruhnya.
    const other = await saveQ(ADMIN, null, twk({ body: "Ditambah admin lain" }));
    await rpc(ADMIN, "admin_add_package_questions", { p_package_id: Y, p_question_ids: [other] });
    const mid = await snapshot();
    await expectError(replace(revised, { p_expect: JSON.stringify(seen), p_exported_at: bank.exported_at }), /BANK_CHANGED/);
    assert.equal(await snapshot(), mid);
    await rpc(ADMIN, "admin_delete_question", { p_id: other });

    const demo = await inPkg(DEMO);
    const done = await replace(revised, { p_expect: JSON.stringify(seen), p_exported_at: bank.exported_at });
    assert.deepEqual(done, seen, "hasil simpan = pratinjau");
    assert.deepEqual((await inPkg(X)).map((q) => q.body), ["Bank massal 1 (revisi)", "Bank massal baru"]);
    assert.deepEqual((await inPkg(Y)).map((q) => q.id), [q3], "stok kurang tetap tersimpan");
    assert.deepEqual(await inPkg(DEMO), demo, "paket yang tidak disebut tidak tersentuh");
  });

  await test("soal terpakai yang dibuang dinonaktifkan, yang belum terpakai dihapus; riwayat peserta utuh", async () => {
    const { rows } = await db.query(`select id, is_active from public.questions where id = any($1)`, [ids]);
    const active = Object.fromEntries(rows.map((r) => [r.id, r.is_active]));
    assert.deepEqual([active[q1], active[q2], active[q3], active[q4]], [true, false, true, undefined]);
    const review = await rpc(U1, "get_attempt_review", { p_attempt_id: att });
    assert.deepEqual(review.questions.map((q) => q.id), [q1, q2]);
    const answered = (await db.query(`select option_id from public.attempt_answers where attempt_id = $1 and question_id = $2`, [att, q2])).rows[0];
    assert.equal(answered.option_id, paper.questions[1].options[1].id);
    await expectDetail(rpc(U2, "start_attempt", { p_package_id: Y }), /PACKAGE_INCOMPLETE/);
  });

  await test("mengunggah file yang sama dua kali tidak menggandakan soal", async () => {
    const file = [
      { row: 2, package_ids: [X], ...twk({ body: "Bank massal ulang A" }) },
      { row: 3, package_ids: [X, Y], ...twk({ body: "Bank massal ulang B" }) },
      { row: 4, package_ids: [], ...twk({ body: "Bank massal tanpa paket" }) },
      // id yang sudah tidak ada (mis. dari file cadangan lama) → dianggap soal baru
      { row: 5, id: q4, package_ids: [Y], ...twk({ body: "Bank massal 4" }) },
    ];
    assert.equal((await replace(file)).inserted, 4);
    const before = await snapshot();
    assert.deepEqual(only(await replace(file)), { inserted: 0, updated: 0, unchanged: 4, attached: 0, detached: 0, removed: 0 });
    assert.equal(await snapshot(), before);
  });

  await test("soal yang diubah di web setelah file diunduh dilaporkan", async () => {
    const bank = await exportBank();
    const rows = toRows(bank.questions.filter((q) => q.package_ids.includes(X)));
    await saveQ(ADMIN, rows[0].id, twk({ body: "Diubah di web" }));
    assert.equal((await replace(rows, { p_commit: false, p_exported_at: bank.exported_at })).stale, 1);
  });

  await test("satu baris salah / id ganda / paket tak dikenal → semuanya batal", async () => {
    const before = await snapshot();
    const ok = { row: 2, package_ids: [X], ...twk({ body: "Tidak boleh tersimpan", topic: "Topik gagal" }) };
    const bad = { row: 7, package_ids: [X], ...twk({ options: [{ label: "A", body: "a" }, { label: "B", body: "b" }] }) };
    await expectDetail(replace([ok, bad]), /INVALID_QUESTION_DATA/, /^Baris 7: .*kunci/);
    await expectDetail(replace([{ ...ok, id: q1 }, { ...ok, id: q1 }]), /INVALID_QUESTION_DATA/, /lebih dari satu baris/);
    await expectError(replace([{ ...ok, package_ids: ["99999999-0000-4000-8000-000000000009"] }]), /PACKAGE_NOT_FOUND/);
    await expectError(replace([]), /INVALID_QUESTION_DATA/);
    // q1 pernah dikerjakan: subtesnya terkunci
    await expectDetail(replace([{ row: 3, id: q1, package_ids: [X], ...tkp() }]), /QUESTION_IN_USE/, /^Baris 3:/);
    assert.equal(await snapshot(), before);
  });

  const clear = (over = {}, uid = ADMIN) => rpc(uid, "admin_clear_questions", { p_commit: true, ...over });
  const hold = (on) => rpc(ADMIN, "admin_set_tryout_hold", { p_hold: on });

  await test("hapus semua soal: hanya admin, wajib Hold, pratinjau tidak mengubah apa pun", async () => {
    const before = await snapshot();
    await expectError(clear({}, U1), /FORBIDDEN/);
    await expectError(asAnon((tx) => tx.query(`select public.admin_clear_questions()`)), /permission denied/);
    await expectError(clear(), /HOLD_REQUIRED/);
    await expectError(clear({ p_package_id: "99999999-0000-4000-8000-000000000009" }), /PACKAGE_NOT_FOUND/);
    await clear({ p_commit: false });
    await hold(true);
    const seen = await clear({ p_commit: false });
    await expectError(clear({ p_expect: JSON.stringify({ ...seen, deleted: seen.deleted + 1 }) }), /BANK_CHANGED/);
    assert.equal(await snapshot(), before);
  });

  await test("hapus semua soal satu paket: soal bersama & paket lain tidak tersentuh, riwayat utuh", async () => {
    const P = await newPkg("bank-p", 2);
    const Q = await newPkg("bank-q", 1);
    const p = [];
    for (const n of [1, 2, 3, 4]) p.push(await saveQ(ADMIN, null, twk({ body: `Hapus massal ${n}` })));
    await rpc(ADMIN, "admin_add_package_questions", { p_package_id: P, p_question_ids: p });
    await rpc(ADMIN, "admin_add_package_questions", { p_package_id: Q, p_question_ids: [p[3]] });
    const a = await rpc(ADMIN, "start_attempt", { p_package_id: P }); // memakai p1 & p2
    const [demo, total] = [await inPkg(DEMO), await countQ()];
    const seen = await clear({ p_package_id: P, p_commit: false });
    assert.deepEqual(seen, { deleted: 1, archived: 2, shared: 1, packages: 1 });
    assert.deepEqual(await clear({ p_package_id: P, p_expect: JSON.stringify(seen) }), seen);
    assert.deepEqual(await inPkg(P), []);
    assert.deepEqual((await inPkg(Q)).map((q) => q.id), [p[3]]);
    assert.deepEqual(await inPkg(DEMO), demo);
    assert.equal(await countQ(), total - 1);
    // Ujian yang sedang berjalan tetap bisa diselesaikan.
    const sheet = await rpc(ADMIN, "get_attempt_questions", { p_attempt_id: a });
    assert.deepEqual(sheet.questions.map((q) => q.id), [p[0], p[1]]);
    await rpc(ADMIN, "submit_attempt", { p_attempt_id: a });
    assert.equal((await rpc(ADMIN, "get_attempt_review", { p_attempt_id: a })).questions.length, 2);
  });

  await test("hapus seluruh bank soal lalu unggah file cadangan: isi semua paket kembali seperti semula", async () => {
    const bank = await exportBank();
    const attempts = async () => (await db.query(`
      select md5(coalesce((select string_agg(a::text, '|' order by a.id) from public.attempts a), '')
        || coalesce((select string_agg(x::text, '|' order by x.attempt_id, x.question_id) from public.attempt_answers x), '')) as h`)).rows[0].h;
    const history = await attempts();
    const seen = await clear({ p_commit: false });
    assert.deepEqual(await clear({ p_expect: JSON.stringify(seen) }), seen);
    assert.equal(await attempts(), history, "riwayat & jawaban peserta tidak berubah");
    const left = (await db.query(`select (select count(*)::int from public.package_questions) as links,
      (select count(*)::int from public.questions where is_active) as active`)).rows[0];
    assert.deepEqual(left, { links: 0, active: 0 });
    assert.deepEqual(await clear(), { deleted: 0, archived: 0, shared: 0, packages: 0 });

    await replace(toRows(bank.questions), { p_exported_at: bank.exported_at });
    const content = (b) => b.questions
      .map((q) => JSON.stringify({ ...q, id: null, package_ids: [...q.package_ids].sort() })).sort();
    assert.deepEqual(content(await exportBank()), content(bank));
    assert.equal(await attempts(), history);
    await hold(false);
  });
}

console.log(`\nSemua ${passed} uji lulus.`);
await db.close();
