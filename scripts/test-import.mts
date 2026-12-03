// Uji parser import soal (Excel & CSV) + template. Jalankan: npm run test:import
// Node menjalankan TypeScript langsung (type stripping), tanpa build.
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { ImportFileError, readSpreadsheet } from "../lib/admin/import-file.ts";
import { buildCsvTemplate, buildXlsxTemplate } from "../lib/admin/import-template.ts";
import { parseImportRecords, questionSchema } from "../lib/admin/question-input.ts";
import { slugify } from "../lib/admin/slug.ts";

let passed = 0;
async function test(name: string, fn: () => unknown) {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    console.error(`  ✗ ${name}`);
    throw err;
  }
}
const enc = (s: string) => {
  const u = new TextEncoder().encode(s);
  return u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;
};
const bufOf = (u: Uint8Array) => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;

console.log("Template");
await test("template .xlsx terbaca kembali tanpa error (3 contoh)", async () => {
  const records = await readSpreadsheet(bufOf(await buildXlsxTemplate()), "template.xlsx");
  const parsed = parseImportRecords(records);
  assert.deepEqual(parsed.errors, []);
  assert.deepEqual(parsed.missingColumns, []);
  assert.deepEqual(parsed.rows.map((r) => [r.row, r.subtest, r.topic]), [
    [2, "TWK", "Pilar Negara"],
    [3, "TIU", "Numerik - Deret Angka"],
    [4, "TKP", "Pelayanan Publik"],
  ]);
  const tiu = parsed.rows[1];
  assert.deepEqual(tiu.options.map((o) => o.body), ["94", "95", "96", "97", "98"]);
  assert.deepEqual(tiu.options.map((o) => o.is_correct), [false, true, false, false, false]);
  assert.ok(tiu.options.every((o) => o.weight === null));
  const tkp = parsed.rows[2];
  assert.deepEqual(tkp.options.map((o) => o.weight), [1, 2, 3, 4, 5]);
  assert.ok(tkp.options.every((o) => o.is_correct === false));
  assert.ok(parsed.rows[0].explanation?.startsWith("Sila keempat"));
});
await test("template .csv terbaca kembali tanpa error", async () => {
  const parsed = parseImportRecords(await readSpreadsheet(enc(buildCsvTemplate()), "template.csv"));
  assert.deepEqual(parsed.errors, []);
  assert.equal(parsed.rows.length, 3);
});

console.log("\nFormat & alias");
await test("CSV titik koma + header alias (Pertanyaan, Pilihan A, Kunci Jawaban)", async () => {
  const csv = [
    "Subtes;Sub Materi;Pertanyaan;Pilihan A;Pilihan B;Pilihan C;Kunci Jawaban;Penjelasan",
    'twk;Integritas;"Soal dengan; titik koma";Satu;Dua;Tiga;c;Karena tiga',
  ].join("\r\n");
  const parsed = parseImportRecords(await readSpreadsheet(enc(csv), "soal.CSV"));
  assert.deepEqual(parsed.errors, []);
  const q = parsed.rows[0];
  assert.equal(q.subtest, "TWK");
  assert.equal(q.body, "Soal dengan; titik koma");
  assert.equal(q.options.length, 3);
  assert.equal(q.options.find((o) => o.is_correct)?.label, "C");
  assert.equal(q.topic, "Integritas");
});
await test("xlsx: sheet bernama Soal diprioritaskan, rich text & angka dibaca sebagai teks", async () => {
  const wb = new ExcelJS.Workbook();
  wb.addWorksheet("Catatan").addRow(["abaikan"]);
  const s = wb.addWorksheet("Soal");
  s.addRow(["subtes", "soal", "opsi_a", "opsi_b", "kunci"]);
  s.addRow(["TIU", { richText: [{ text: "Hasil 2 + " }, { text: "3", font: { bold: true } }] }, 5, 6, "A"]);
  const records = await readSpreadsheet(bufOf(new Uint8Array(await wb.xlsx.writeBuffer())), "x.xlsx");
  const parsed = parseImportRecords(records);
  assert.deepEqual(parsed.errors, []);
  assert.equal(parsed.rows[0].body, "Hasil 2 + 3");
  assert.equal(parsed.rows[0].options[0].body, "5");
});

console.log("\nValidasi per baris");
await test("error menyebut nomor baris yang tepat (baris kosong tetap dihitung)", async () => {
  const csv = [
    "subtes,soal,opsi_a,opsi_b,opsi_c,opsi_d,opsi_e,kunci,bobot_a,bobot_b,bobot_c,bobot_d,bobot_e",
    "TWK,Benar,a,b,c,d,e,A,,,,,", // 2 ok
    "", // 3 kosong
    "TWK,Tanpa kunci,a,b,c,d,e,,,,,,", // 4
    "TIU,Kunci di luar opsi,a,b,,,,E,,,,,", // 5
    "TKP,Bobot kurang,a,b,c,d,e,,1,2,3,4,", // 6
    "TKP,Tanpa bobot lima,a,b,c,d,e,,1,2,3,4,4", // 7
    "TIU,Opsi lompat,a,,c,,,A,,,,,", // 8
    "XYZ,Subtes salah,a,b,,,,A,,,,,", // 9
    "TWK,,a,b,,,,A,,,,,", // 10 soal kosong
    "TKP,Benar,a,b,c,d,e,,5,4,3,2,1", // 11 ok
  ].join("\n");
  const parsed = parseImportRecords(await readSpreadsheet(enc(csv), "x.csv"));
  assert.deepEqual(parsed.rows.map((r) => r.row), [2, 11]);
  const byRow = Object.fromEntries(parsed.errors.map((e) => [e.row, e.messages.join(" | ")]));
  assert.deepEqual(Object.keys(byRow).map(Number), [4, 5, 6, 7, 8, 9, 10]);
  assert.match(byRow[4], /kunci wajib/);
  assert.match(byRow[5], /Kunci "E" tidak cocok/);
  assert.match(byRow[6], /Bobot opsi E harus bilangan 1–5/);
  assert.doesNotMatch(byRow[6], /\|/, "pesan bobot tidak boleh ganda");
  assert.match(byRow[7], /berbobot 5/);
  assert.match(byRow[8], /Opsi B kosong/);
  assert.match(byRow[9], /Subtes harus/);
  assert.match(byRow[10], /Teks soal wajib/);
});
await test("kolom wajib yang hilang dilaporkan", async () => {
  const parsed = parseImportRecords(await readSpreadsheet(enc("subtes,pertanyaan,opsi_a\nTWK,x,y"), "x.csv"));
  assert.deepEqual(parsed.missingColumns, ["opsi_b"]);
});
await test("file salah format / kosong / rusak ditolak dengan pesan jelas", async () => {
  await assert.rejects(readSpreadsheet(enc("abc"), "soal.xls"), (e) => e instanceof ImportFileError && /xlsx atau \.csv/.test(e.message));
  await assert.rejects(readSpreadsheet(new ArrayBuffer(0), "a.csv"), /File kosong/);
  await assert.rejects(readSpreadsheet(enc("bukan zip"), "a.xlsx"), /tidak bisa dibaca/);
  await assert.rejects(readSpreadsheet(enc("subtes,soal\n"), "a.csv"), /Tidak ada baris data/);
});

console.log("\nSkema form");
await test("questionSchema: normalisasi TKP/TWK & URL berbahaya ditolak", () => {
  const ok = questionSchema.parse({
    subtest: "TKP",
    body: " Soal ",
    options: [
      { label: "A", body: "x", weight: 5, is_correct: true },
      { label: "B", body: "y", weight: 1 },
    ],
  });
  assert.equal(ok.body, "Soal");
  assert.deepEqual(ok.options.map((o) => [o.is_correct, o.weight]), [[false, 5], [false, 1]]);
  assert.equal(ok.image_url, null);
  assert.equal(ok.explanation, null);
  const bad = questionSchema.safeParse({
    subtest: "TWK",
    body: "x",
    image_url: "javascript:alert(1)",
    options: [{ label: "A", body: "a", is_correct: true }, { label: "B", body: "b" }],
  });
  assert.equal(bad.success, false);
});

await test("slugify membuang diakritik & simbol", () => {
  assert.equal(slugify("Tryout SKD #2 — Sulit Café"), "tryout-skd-2-sulit-cafe");
});

console.log(`\nSemua ${passed} uji import lulus.`);
