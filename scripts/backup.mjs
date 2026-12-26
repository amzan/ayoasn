// Cadangan terenkripsi database (semua tabel public dan game + akun login) dan gambar soal produksi.
// Hanya membaca, lewat Supabase CLI yang sudah login & link. Cara pakai: README "Cadangan & pemulihan".
//   node scripts/backup.mjs [tabel …]         cadangkan (tanpa nama tabel = semuanya)
//   node scripts/backup.mjs restore FILE.enc  ubah menjadi file .sql
import { execFileSync } from "node:child_process";
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync, gzipSync } from "node:zlib";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = resolve(process.env.BACKUP_DIR || join(root, "backups"));
const PAGE = 500;
const BUCKET = "question-images";
const AUTH_TABLES = ["auth.users", "auth.identities", "auth.mfa_factors"];

const password = process.env.BACKUP_PASSWORD ?? "";
if (password.length < 12) {
  console.error("Isi BACKUP_PASSWORD (minimal 12 karakter) lebih dulu.");
  process.exit(1);
}
const keyFor = (salt) => scryptSync(password, salt, 32);

// File: salt(16) + iv(12) + tag(16) + AES-256-GCM(gzip(JSON)).
function encrypt(data) {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFor(salt), iv);
  const body = Buffer.concat([cipher.update(gzipSync(data)), cipher.final()]);
  return Buffer.concat([salt, iv, cipher.getAuthTag(), body]);
}
function decrypt(file) {
  const decipher = createDecipheriv("aes-256-gcm", keyFor(file.subarray(0, 16)), file.subarray(16, 28), {
    authTagLength: 16,
  });
  decipher.setAuthTag(file.subarray(28, 44));
  return gunzipSync(Buffer.concat([decipher.update(file.subarray(44)), decipher.final()]));
}

// Jeda (detik) sebelum tiap percobaan ulang saat server Supabase terganggu sesaat (mis. 502/503).
const RETRY_WAITS = [5, 15, 30, 60, 120];

/** Aman diulang karena hanya membaca. Kesalahan 4xx (SQL salah, belum login) tidak akan sembuh sendiri, jadi langsung gagal. */
function query(sql) {
  for (let i = 0; ; i++) {
    try {
      return queryOnce(sql);
    } catch (err) {
      const text = String(err.stderr || err.message);
      if (i === RETRY_WAITS.length || /unexpected status 4(?!29|08)\d\d/.test(text)) throw err;
      const status = text.match(/unexpected status \d+/)?.[0] ?? "koneksi atau CLI gagal";
      console.log(`  Supabase terganggu (${status}), coba lagi dalam ${RETRY_WAITS[i]} detik`);
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, RETRY_WAITS[i] * 1000);
    }
  }
}

function queryOnce(sql) {
  const out = execFileSync(
    process.execPath,
    [join(root, "node_modules/supabase/dist/supabase.js"), "db", "query", "--remote", "--read-only", "-o", "json", sql],
    { cwd: root, encoding: "utf8", maxBuffer: 1 << 30, stdio: ["ignore", "pipe", "pipe"] },
  );
  const res = JSON.parse(out.slice(out.search(/[[{]/)));
  const rows = Array.isArray(res) ? res : res.rows;
  if (!Array.isArray(rows)) throw new Error("Jawaban Supabase CLI tidak dikenali.");
  return rows;
}

async function backup(only) {
  // Kolom generated tidak bisa diisi ulang, jadi tidak ikut dicatat.
  const tables = query(`
    select n.nspname || '.' || c.relname as name,
           (select jsonb_agg(quote_ident(a.attname) order by a.attnum) from pg_attribute a
             where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped and a.attgenerated = '') as cols,
           (select string_agg(quote_ident(a.attname), ', ' order by a.attnum) from pg_index i
             join pg_attribute a on a.attrelid = c.oid and a.attnum = any(i.indkey)
             where i.indrelid = c.oid and i.indisprimary) as pk
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where c.relkind in ('r', 'p')
      and (n.nspname in ('public', 'game') or n.nspname || '.' || c.relname in (${AUTH_TABLES.map((t) => `'${t}'`).join(", ")}))
    order by n.nspname, c.relname`).filter((t) => only.length === 0 || only.includes(t.name));
  if (tables.length < Math.max(only.length, 1)) throw new Error("Ada tabel yang tidak ditemukan.");

  const data = { createdAt: new Date().toISOString(), tables: [] };
  for (const { name, cols, pk } of tables) {
    const total = query(`select count(*)::int as n from ${name}`)[0].n;
    const rows = [];
    // Urut primary key dan baca sampai habis: baris yang berubah atau bertambah di sela halaman (game sedang dimainkan)
    // paling-paling tercatat dua kali, tidak terlewat. ctid berpindah setiap kali baris diubah.
    for (let page; !page || page.length === PAGE; ) {
      page = query(
        `select to_jsonb(t) as r from (select * from ${name} order by ${pk ?? "ctid"} limit ${PAGE} offset ${rows.length}) t`,
      );
      for (const p of page) rows.push(p.r);
    }
    if (rows.length < total) throw new Error(`${name}: hanya ${rows.length} dari ${total} baris terbaca.`);
    data.tables.push({ name, cols, rows });
    console.log(`  ${name}: ${rows.length} baris`);
  }

  mkdirSync(outDir, { recursive: true });
  const file = join(outDir, `ayoasn-${data.createdAt.replace(/[:.]/g, "-")}.enc`);
  const json = Buffer.from(JSON.stringify(data));
  writeFileSync(file, encrypt(json));
  if (!decrypt(readFileSync(file)).equals(json)) throw new Error("File cadangan rusak setelah ditulis.");
  console.log(`Database: ${file}`);
  if (only.length === 0) await backupImages();
}

/** Bucket publik, jadi cukup diunduh lewat URL; yang sudah ada dilewati. */
async function backupImages() {
  const envFile = [".env.local", ".env"].map((f) => join(root, f)).find(existsSync);
  if (envFile) process.loadEnvFile(envFile);
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!base) throw new Error("NEXT_PUBLIC_SUPABASE_URL belum diisi; gambar tidak dicadangkan.");
  const dir = join(outDir, "gambar");
  const names = query(`select name from storage.objects where bucket_id = '${BUCKET}' order by name`).map((r) => r.name);
  let saved = 0;
  const failed = [];
  for (const name of names) {
    const path = resolve(dir, name);
    if (!path.startsWith(dir + sep)) throw new Error(`Nama file tidak wajar: ${name}`);
    if (existsSync(path)) continue;
    const url = `${base}/storage/v1/object/public/${BUCKET}/${name.split("/").map(encodeURIComponent).join("/")}`;
    const res = await fetch(url);
    if (!res.ok) {
      failed.push(`${name} (${res.status})`);
      continue;
    }
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, Buffer.from(await res.arrayBuffer()));
    saved++;
  }
  console.log(`Gambar: ${saved} baru, ${names.length} total di ${dir}`);
  if (failed.length) throw new Error(`Gagal mengunduh ${failed.length} gambar: ${failed.slice(0, 5).join(", ")}`);
}

function restore(file) {
  const { createdAt, tables } = JSON.parse(decrypt(readFileSync(file)).toString("utf8"));
  const sql = [
    `-- Cadangan AyoASN ${createdAt}. Baris yang sudah ada tidak ditimpa.`,
    "begin;",
    "set local session_replication_role = replica; -- tanpa trigger & pemeriksaan foreign key",
  ];
  for (const { name, cols, rows } of tables) {
    for (let i = 0; i < rows.length; i += PAGE) {
      const tag = `$b${randomBytes(8).toString("hex")}$`;
      const json = JSON.stringify(rows.slice(i, i + PAGE));
      sql.push(
        `insert into ${name} (${cols.join(", ")}) overriding system value\n` +
          `select ${cols.join(", ")} from jsonb_populate_recordset(null::${name}, ${tag}${json}${tag}::jsonb)\n` +
          "on conflict do nothing;",
      );
    }
    // Nomor otomatis dilanjutkan dari yang terbesar, agar baris baru tidak bentrok.
    if (typeof rows[0]?.id === "number") {
      sql.push(`select setval(s::regclass, (select max(id) from ${name})) from pg_get_serial_sequence('${name}', 'id') s where s is not null;`);
    }
  }
  sql.push("commit;", "");
  const out = `${file.replace(/\.enc$/, "")}.sql`;
  writeFileSync(out, sql.join("\n"), { mode: 0o600 });
  console.log(`${out} (berisi data pribadi tanpa enkripsi; hapus setelah dipakai)`);
}

const args = process.argv.slice(2);
try {
  if (args[0] === "restore") restore(resolve(args[1] ?? ""));
  else await backup(args);
} catch (err) {
  console.error("Gagal:", err.stderr || err.message);
  process.exit(1);
}
