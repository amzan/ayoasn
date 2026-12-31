// Uji parser import soal (Excel & CSV) + template. Jalankan: npm run test:import
// Node menjalankan TypeScript langsung (type stripping), tanpa build.
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { EMBEDDED_IMAGE_PREFIX, ImportFileError, readImportFile, readSpreadsheet } from "../lib/admin/import-file.ts";
import { buildCsvTemplate, buildXlsxTemplate } from "../lib/admin/import-template.ts";
import {
  type BankExport,
  type BankQuestion,
  buildBankWorkbook,
  findDuplicateRows,
  isBankFile,
  MAX_BANK_ROWS,
  packageLabels,
  parseBankRecords,
} from "../lib/admin/question-bank.ts";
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

console.log("\nGambar di dalam .xlsx");
// PNG 1×1 piksel.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const xlsxBuf = async (wb: ExcelJS.Workbook) => bufOf(new Uint8Array(await wb.xlsx.writeBuffer()));
function imageWorkbook() {
  const wb = new ExcelJS.Workbook();
  const s = wb.addWorksheet("Soal");
  s.addRow(["subtes", "soal", "gambar", "opsi_a", "opsi_b", "gambar_b", "kunci"]);
  s.addRow(["TIU", "Gambar mana yang benar?", "", "Teks A", "", "", "B"]);
  s.addRow(["TWK", "Tanpa gambar", "", "a", "b", "", "A"]);
  return { wb, s };
}
await test("xlsx: gambar mengambang di kolom gambar & gambar_x dipetakan ke soal & opsi", async () => {
  const { wb, s } = imageWorkbook();
  const id = wb.addImage({ buffer: PNG as unknown as ExcelJS.Buffer, extension: "png" });
  s.addImage(id, { tl: { col: 2.2, row: 1.3 }, ext: { width: 20, height: 20 } }); // C2 → gambar
  s.addImage(id, { tl: { col: 5, row: 1 }, ext: { width: 20, height: 20 } }); // F2 → gambar_b
  const { records, images } = await readImportFile(await xlsxBuf(wb), "x.xlsx");
  const parsed = parseImportRecords(records);
  assert.deepEqual(parsed.errors, []);
  const q = parsed.rows[0];
  assert.ok(q.image_url?.startsWith(EMBEDDED_IMAGE_PREFIX));
  assert.equal(q.options[1].body, "");
  assert.ok(q.options[1].image_url?.startsWith(EMBEDDED_IMAGE_PREFIX), "opsi B cukup berupa gambar");
  assert.equal(q.options[0].image_url, null);
  assert.equal(images.get(q.image_url!)?.ext, "png");
  assert.equal(parsed.rows[1].image_url, null);
});
await test("xlsx: gambar di kolom opsi_a menjadi gambar opsi A; dua gambar di satu sel ditolak", async () => {
  const { wb, s } = imageWorkbook();
  s.getCell("E2").value = "B";
  const id = wb.addImage({ buffer: PNG as unknown as ExcelJS.Buffer, extension: "png" });
  s.addImage(id, { tl: { col: 3, row: 1 }, ext: { width: 20, height: 20 } }); // D2 → gambar_a
  const parsed = parseImportRecords(await readSpreadsheet(await xlsxBuf(wb), "x.xlsx"));
  assert.deepEqual(parsed.errors, []);
  assert.ok(parsed.rows[0].options[0].image_url?.startsWith(EMBEDDED_IMAGE_PREFIX));
  s.addImage(id, { tl: { col: 3.5, row: 1 }, ext: { width: 20, height: 20 } });
  await assert.rejects(readSpreadsheet(await xlsxBuf(wb), "x.xlsx"), /Baris 2: kolom gambar_a berisi lebih dari satu gambar/);
});
await test("xlsx: gambar buatan openpyxl (XML tanpa prefix xdr:, path absolut) terbaca", async () => {
  const { wb, s } = imageWorkbook();
  s.getCell("E2").value = "B";
  const id = wb.addImage({ buffer: PNG as unknown as ExcelJS.Buffer, extension: "png" });
  s.addImage(id, { tl: { col: 2, row: 1 }, ext: { width: 20, height: 20 } }); // C2 → gambar
  const zip = await JSZip.loadAsync(await xlsxBuf(wb));
  const drawing = Object.keys(zip.files).find((p) => /^xl\/drawings\/drawing\d+\.xml$/.test(p))!;
  const xml = await zip.file(drawing)!.async("string");
  zip.file(drawing, xml.replace(/<(\/?)xdr:/g, "<$1").replace(/xmlns:xdr=/, "xmlns="));
  const relsPath = drawing.replace("drawings/", "drawings/_rels/") + ".rels";
  zip.file(relsPath, (await zip.file(relsPath)!.async("string")).replace(/Target="\.\.\/media\//g, 'Target="/xl/media/'));
  const parsed = parseImportRecords(await readSpreadsheet(bufOf(await zip.generateAsync({ type: "uint8array" })), "x.xlsx"));
  assert.deepEqual(parsed.errors, []);
  assert.ok(parsed.rows[0].image_url?.startsWith(EMBEDDED_IMAGE_PREFIX));
});
await test("xlsx: gambar WPS Office (=DISPIMG) terbaca", async () => {
  const { wb, s } = imageWorkbook();
  s.getCell("E2").value = "B";
  const zip = await JSZip.loadAsync(await xlsxBuf(wb));
  const sheetPath = "xl/worksheets/sheet1.xml";
  const sheetXml = (await zip.file(sheetPath)!.async("string")).replace(
    /<c r="D2"[^>]*?(\/>|>[\s\S]*?<\/c>)/,
    '<c r="D2" t="str"><f>_xlfn.DISPIMG(&quot;ID_ABC123&quot;,1)</f><v>=DISPIMG("ID_ABC123",1)</v></c>',
  );
  assert.match(sheetXml, /DISPIMG/);
  zip.file(sheetPath, sheetXml);
  zip.file(
    "xl/cellimages.xml",
    `<etc:cellImages xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:etc="http://www.wps.cn/officeDocument/2017/etCustomData"><etc:cellImage><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="2" name="ID_ABC123" descr=""/><xdr:cNvPicPr/></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId1"/></xdr:blipFill></xdr:pic></etc:cellImage></etc:cellImages>`,
  );
  zip.file(
    "xl/_rels/cellimages.xml.rels",
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.png"/></Relationships>`,
  );
  zip.file("xl/media/image1.png", PNG);
  const parsed = parseImportRecords(await readSpreadsheet(bufOf(await zip.generateAsync({ type: "uint8array" })), "x.xlsx"));
  assert.deepEqual(parsed.errors, []);
  const a = parsed.rows[0].options[0];
  assert.equal(a.body, "", "isi rumus DISPIMG tidak boleh jadi teks opsi");
  assert.ok(a.image_url?.startsWith(EMBEDDED_IMAGE_PREFIX), "gambar di kolom opsi_a → gambar opsi A");
});
await test("xlsx: gambar bukan PNG/JPG ditolak", async () => {
  const { wb, s } = imageWorkbook();
  const id = wb.addImage({ buffer: Buffer.from("bukan gambar") as unknown as ExcelJS.Buffer, extension: "png" });
  s.addImage(id, { tl: { col: 2, row: 1 }, ext: { width: 20, height: 20 } });
  await assert.rejects(readSpreadsheet(await xlsxBuf(wb), "x.xlsx"), /Baris 2: format gambar harus PNG atau JPG/);
});
await test('xlsx: gambar "Place in Cell" (Excel 365, richData) terbaca', async () => {
  const { wb } = imageWorkbook();
  const zip = await JSZip.loadAsync(await xlsxBuf(wb));
  const sheetPath = "xl/worksheets/sheet1.xml";
  let sheetXml = await zip.file(sheetPath)!.async("string");
  const cellRe = (ref: string) => new RegExp(`<c r="${ref}"[^>]*?(/>|>[\\s\\S]*?</c>)`);
  sheetXml = sheetXml.replace(cellRe("C2"), '<c r="C2" t="e" vm="1"><v>#VALUE!</v></c>');
  sheetXml = sheetXml.replace(cellRe("F2"), '<c r="F2" t="e" vm="2"><v>#VALUE!</v></c>');
  assert.match(sheetXml, /vm="2"/);
  zip.file(sheetPath, sheetXml);
  const ext = '<extLst><ext uri="{3e2802c4-a4d2-4d8b-9148-e3be6c30e623}"><xlrd:rvb i="I"/></ext></extLst>';
  zip.file(
    "xl/metadata.xml",
    `<metadata xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:xlrd="http://schemas.microsoft.com/office/spreadsheetml/2017/richdata"><metadataTypes count="1"><metadataType name="XLRICHVALUE" minSupportedVersion="120000"/></metadataTypes><futureMetadata name="XLRICHVALUE" count="2"><bk>${ext.replace("I", "0")}</bk><bk>${ext.replace("I", "1")}</bk></futureMetadata><valueMetadata count="2"><bk><rc t="1" v="0"/></bk><bk><rc t="1" v="1"/></bk></valueMetadata></metadata>`,
  );
  zip.file(
    "xl/richData/rdrichvaluestructure.xml",
    `<rvStructures xmlns="http://schemas.microsoft.com/office/spreadsheetml/2017/richdata" count="1"><s t="_localImage"><k n="_rvRel:LocalImageIdentifier" t="i"/><k n="CalcOrigin" t="i"/></s></rvStructures>`,
  );
  zip.file(
    "xl/richData/rdrichvalue.xml",
    `<rvData xmlns="http://schemas.microsoft.com/office/spreadsheetml/2017/richdata" count="2"><rv s="0"><v>0</v><v>5</v></rv><rv s="0"><v>1</v><v>5</v></rv></rvData>`,
  );
  zip.file(
    "xl/richData/richValueRel.xml",
    `<richValueRels xmlns="http://schemas.microsoft.com/office/spreadsheetml/2022/richvaluerel" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><rel r:id="rId1"/><rel r:id="rId2"/></richValueRels>`,
  );
  zip.file(
    "xl/richData/_rels/richValueRel.xml.rels",
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image1.png"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image2.jpeg"/></Relationships>`,
  );
  zip.file("xl/media/image1.png", PNG);
  zip.file("xl/media/image2.jpeg", Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]));
  const { records, images } = await readImportFile(bufOf(await zip.generateAsync({ type: "uint8array" })), "x.xlsx");
  const parsed = parseImportRecords(records);
  assert.deepEqual(parsed.errors, []);
  const q = parsed.rows[0];
  assert.equal(images.get(q.image_url!)?.ext, "png");
  assert.equal(q.options[1].body, "");
  assert.equal(images.get(q.options[1].image_url!)?.ext, "jpg");
  assert.equal(images.size, 2);
});

console.log("\nBank soal: unduh → revisi → unggah");
const P = [
  { id: "10000000-0000-4000-8000-00000000000a", title: "Tryout SKD 1", slug: "tryout-skd-1" },
  { id: "10000000-0000-4000-8000-00000000000b", title: "Tryout Kembar", slug: "kembar-a" },
  { id: "10000000-0000-4000-8000-00000000000c", title: "tryout  kembar", slug: "kembar-b" },
  { id: "10000000-0000-4000-8000-00000000000d", title: "TWK | TIU", slug: "twk-tiu" },
];
const qid = (n: number) => `20000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const bankQ = (n: number, over: Partial<BankQuestion> = {}): BankQuestion => ({
  id: qid(n),
  package_ids: [P[0].id],
  subtest: "TIU",
  topic: "Numerik",
  difficulty: "sulit",
  is_active: true,
  body: `Soal ${n}`,
  image_url: null,
  explanation: null,
  options: ["1/2", "0,50", "007", "=1+1", "<b>&\"'"].map((body, i) => ({
    label: "ABCDE"[i], body, image_url: null, is_correct: i === 2, weight: null,
  })),
  ...over,
});
const BANK: BankExport = {
  exported_at: "2026-12-31T05:06:07.123456+00:00",
  packages: P,
  questions: [
    bankQ(1, { package_ids: [P[0].id, P[1].id, P[3].id], body: "Baris satu\nBaris dua $\\frac{1}{2}$ 😀 é", explanation: "- a\n- b" }),
    bankQ(2, {
      subtest: "TKP", topic: null, is_active: false, package_ids: [], image_url: "https://x.test/a.png",
      options: [3, 5, 1, 2].map((weight, i) => ({
        label: "ABCD"[i], body: i === 1 ? "" : `o${i}`, image_url: i === 1 ? "https://x.test/b.png" : null, is_correct: false, weight,
      })),
    }),
  ],
};
const readBank = async (buf: ArrayBuffer) => {
  const file = await readImportFile(buf, "bank.xlsx", MAX_BANK_ROWS);
  return { ...file, ...parseBankRecords(file.records, P) };
};
const editBank = async (edit: (s: ExcelJS.Worksheet, col: (k: string) => string) => void, bank = BANK) => {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(bufOf(await buildBankWorkbook(bank)));
  const s = wb.getWorksheet("Soal")!;
  const headers = (s.getRow(1).values as string[]).slice(1);
  edit(s, (k) => s.getColumn(headers.indexOf(k) + 1).letter);
  return readBank(await xlsxBuf(wb));
};
await test("isi file unduhan terbaca kembali persis sama (paket, id, simbol, baris baru, gambar)", async () => {
  const res = await readBank(bufOf(await buildBankWorkbook(BANK)));
  assert.deepEqual(res.errors, []);
  assert.equal(res.exportedAt, BANK.exported_at);
  assert.equal(isBankFile(res.records), true);
  assert.deepEqual(
    res.rows,
    BANK.questions.map((q, i) => ({ ...q, row: i + 2 })),
  );
});
await test("paket: nama ganda/ber-tanda | ditulis slug; nama tak dikenal & ambigu ditolak", async () => {
  assert.deepEqual([...packageLabels(P).values()], ["Tryout SKD 1", "kembar-a", "kembar-b", "twk-tiu"]);
  const res = await editBank((s, col) => {
    s.getCell(`${col("paket")}2`).value = "TRYOUT  skd 1 | Paket Salah";
    s.getCell(`${col("paket")}3`).value = "Tryout Kembar";
  });
  assert.match(res.errors[0].messages.join(), /"Paket Salah" tidak ditemukan/);
  assert.match(res.errors[1].messages.join(), /kembar-a atau kembar-b/);
});
await test("id_soal ganda/rusak, status, kesulitan & sel tanggal ditolak per baris", async () => {
  const bank = { ...BANK, questions: [1, 2, 3, 4, 5].map((n) => bankQ(n)) };
  const res = await editBank((s, col) => {
    s.getCell(`${col("id_soal")}3`).value = qid(1);
    s.getCell(`${col("id_soal")}4`).value = "abc";
    s.getCell(`${col("status")}5`).value = "libur";
    s.getCell(`${col("kesulitan")}5`).value = "mudah";
    s.getCell(`${col("opsi_a")}6`).value = new Date(Date.UTC(2026, 1, 1));
    s.getCell(`${col("opsi_a")}6`).numFmt = "dd/mm/yyyy"; // seperti yang dilakukan Excel
  }, bank);
  const msg = Object.fromEntries(res.errors.map((e) => [e.row, e.messages.join(" ")]));
  assert.deepEqual(Object.keys(msg), ["3", "4", "5", "6"]);
  assert.match(msg[3], /sama dengan baris 2/);
  assert.match(msg[4], /id_soal tidak valid/);
  assert.match(msg[5], /sedang, sulit.*aktif atau nonaktif/);
  assert.match(msg[6], /opsi_a berubah menjadi tanggal/);
});
await test("baris baru boleh tanpa id/kesulitan/status; salinan persis ditolak, kembar lama hanya dilaporkan", async () => {
  const bank = { ...BANK, questions: [bankQ(1), bankQ(2, { body: "Soal 1" })] };
  const res = await editBank((s, col) => {
    for (const r of [4, 5]) {
      for (const k of ["paket", "subtes", "soal", "opsi_a", "opsi_b", "opsi_c", "opsi_d", "opsi_e", "kunci"]) {
        s.getCell(`${col(k)}${r}`).value = s.getCell(`${col(k)}2`).value;
      }
    }
    s.getCell(`${col("soal")}5`).value = "Soal baru";
  }, bank);
  assert.deepEqual(res.errors, []);
  const fresh = res.rows.find((r) => r.row === 5)!;
  assert.deepEqual([fresh.id, fresh.difficulty, fresh.is_active], [null, null, null]);
  const dup = findDuplicateRows(res.rows);
  assert.deepEqual(dup.existing, [[2, 3]]);
  assert.deepEqual(dup.errors.map((e) => e.row), [4]);
});
await test("gambar ikut diunduh; URL di sel yang menentukan walau gambarnya bergeser", async () => {
  const [u1, u2] = ["a", "b"].map((n) => `https://x.test/${n}.png`);
  const img = (n: number) => ({ data: new Uint8Array([...PNG, n]), ext: "png" as const, contentType: "image/png" });
  const opt = (url: string | null) => [u2, url].map((image_url, i) => ({
    label: "AB"[i], body: image_url ? "" : `t${i}`, image_url, is_correct: i === 0, weight: null,
  }));
  const bank = { ...BANK, questions: [
    bankQ(1, { image_url: u1, options: opt(null) }), bankQ(2, { options: opt(u1) }), bankQ(3, { image_url: "https://luar.test/x.png" }),
  ] };
  const pics = new Map([[u1, img(1)], [u2, img(2)]]);
  const wbOf = async () => {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(bufOf(await buildBankWorkbook(bank, pics)));
    const s = wb.getWorksheet("Soal")!;
    const at = (k: string) => (s.getRow(1).values as string[]).indexOf(k);
    return { wb, s, at };
  };
  const { wb, s, at } = await wbOf();
  assert.equal(s.getImages().length, 4, "satu gambar per sel bergambar");
  const same = await readBank(await xlsxBuf(wb));
  assert.deepEqual(same.errors, []);
  assert.deepEqual(same.rows, bank.questions.map((q, i) => ({ ...q, row: i + 2 })));
  assert.equal(same.images.size, 0, "tidak ada yang diunggah ulang");
  assert.deepEqual(same.bankImages, { overEmptyCell: [], pictureMissing: [] });

  const add = (book: ExcelJS.Workbook, sheet: ExcelJS.Worksheet, n: number, col: number, row: number) =>
    sheet.addImage(book.addImage({ buffer: Buffer.from(img(n).data) as unknown as ExcelJS.Buffer, extension: "png" }), {
      tl: { col: col - 1, row: row - 1 }, ext: { width: 20, height: 20 },
    });
  // Gambar bawaan bergeser ke baris 3 (sel kosong) & 4 (sel ber-URL); gambar baru menimpa baris 2.
  add(wb, s, 2, at("gambar"), 3);
  add(wb, s, 2, at("gambar"), 4);
  add(wb, s, 7, at("gambar"), 2);
  const res = await readBank(await xlsxBuf(wb));
  assert.deepEqual(res.errors, []);
  assert.ok(res.rows[0].image_url?.startsWith(EMBEDDED_IMAGE_PREFIX));
  assert.equal(res.images.size, 1);
  assert.deepEqual([res.rows[1].image_url, res.rows[2].image_url], [null, "https://luar.test/x.png"]);
  assert.deepEqual(res.bankImages.overEmptyCell, [3]);

  // Baris soal baru dengan gambar bawaan yang disalin memakai URL yang sama; sel dikosongkan = gambar dihapus.
  const b = await wbOf();
  for (const k of ["paket", "subtes", "opsi_a", "opsi_b", "kunci"]) b.s.getCell(5, b.at(k)).value = k === "subtes" ? "TIU" : k === "kunci" ? "A" : k === "paket" ? "" : k;
  b.s.getCell(5, b.at("soal")).value = "Soal baru";
  add(b.wb, b.s, 1, b.at("gambar"), 5);
  b.s.getCell(2, b.at("gambar")).value = null;
  const res2 = await readBank(await xlsxBuf(b.wb));
  assert.deepEqual([res2.rows[0].image_url, res2.rows[3].image_url], [null, u1]);
  assert.deepEqual(res2.bankImages.overEmptyCell, [2]);
});
await test("sel berisi error Excel (#VALUE!) ditolak, bukan dianggap kosong", async () => {
  const res = await editBank((s, col) => { s.getCell(`${col("gambar")}2`).value = { error: "#VALUE!" } as ExcelJS.CellErrorValue; });
  assert.match(res.errors[0].messages.join(" "), /gambar berisi error Excel/);
});
await test("template import: kolom sama dengan unduhan bank soal, tetapi tidak dianggap file bank soal", async () => {
  const headerOf = async (b: Uint8Array) => {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(bufOf(b));
    return (wb.getWorksheet("Soal")!.getRow(1).values as string[]).slice(1);
  };
  const xlsx = await buildXlsxTemplate(P.map((p) => ({ label: packageLabels(P).get(p.id)!, slug: p.slug })));
  const columns = await headerOf(await buildBankWorkbook(BANK));
  assert.deepEqual(await headerOf(xlsx), columns);
  assert.equal(buildCsvTemplate().replace("\uFEFF", "").split("\r\n")[0], columns.join(","));

  const { records, exportedAt } = await readImportFile(bufOf(xlsx), "t.xlsx");
  assert.deepEqual([isBankFile(records), exportedAt], [false, null]);
  records[0].values.paket = "Tryout SKD 1 | twk-tiu";
  const parsed = parseBankRecords(records, P, false);
  assert.deepEqual(parsed.errors, []);
  assert.deepEqual(parsed.rows.map((r) => [r.id, r.package_ids.length, r.difficulty, r.is_active]), [
    [null, 2, "sedang", true], [null, 0, "sedang", true], [null, 0, "sedang", true],
  ]);
});
await test("template lama tanpa kolom paket tetap bisa diimpor, tetapi ditolak di ganti massal", async () => {
  const old = await readSpreadsheet(enc("subtes,soal,opsi_a,opsi_b,kunci\nTWK,x,a,b,A"), "x.csv");
  assert.deepEqual(parseBankRecords(old, P, false).rows.map((r) => [r.package_ids, r.difficulty, r.is_active]), [[[], null, null]]);
  assert.deepEqual(parseBankRecords(old, P).missingColumns, ["paket"]);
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

await test("zip bomb ditolak sebelum diekstrak", async () => {
  const zip = await JSZip.loadAsync(await buildXlsxTemplate());
  zip.file("xl/media/besar.bin", new Uint8Array(160 * 1024 * 1024));
  const bomb = await zip.generateAsync({ type: "arraybuffer", compression: "DEFLATE" });
  assert.ok(bomb.byteLength < 1024 * 1024);
  await assert.rejects(readImportFile(bomb, "soal.xlsx"), /terlalu besar setelah diekstrak/);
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
