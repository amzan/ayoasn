// File Excel bank soal: diunduh lengkap dengan nama paket, direvisi admin, lalu diunggah
// kembali untuk mengganti isi paket. Aturan penggantiannya ada di RPC admin_replace_question_bank.
//
// Seperti question-input.ts, file ini tanpa alias `@/` agar bisa diuji langsung dengan Node.
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { type EmbeddedImage, IMAGE_SHEET, imageHash, INFO_SHEET } from "./import-file.ts";
import { COLUMN_GUIDE, columnWidth, IMAGE_GUIDE } from "./import-template.ts";
import {
  type ImportRow,
  type ImportRowError,
  normalizeHeader,
  parseImportRecords,
  QUESTION_DIFFICULTIES,
  type QuestionDifficulty,
  type SheetRecord,
  type SubtestCode,
  TEMPLATE_COLUMNS,
} from "./question-input.ts";

export const MAX_BANK_ROWS = 10_000;
export const BANK_COLUMNS = ["paket", ...TEMPLATE_COLUMNS, "kesulitan", "status", "id_soal"] as const;

export interface BankPackage {
  id: string;
  title: string;
  slug: string;
}

export interface BankQuestion {
  id: string;
  package_ids: string[];
  subtest: SubtestCode;
  topic: string | null;
  difficulty: QuestionDifficulty;
  is_active: boolean;
  body: string;
  image_url: string | null;
  explanation: string | null;
  options: { label: string; body: string; image_url: string | null; is_correct: boolean; weight: number | null }[];
}

export interface BankExport {
  exported_at: string;
  packages: BankPackage[];
  questions: BankQuestion[];
}

export interface BankRow extends Omit<ImportRow, "difficulty" | "is_active"> {
  id: string | null;
  package_ids: string[];
  /** null = kolom kosong: pertahankan nilai lama (soal baru: sedang & aktif). */
  difficulty: QuestionDifficulty | null;
  is_active: boolean | null;
}

// ---------------------------------------------------------------------------
// Nama paket ↔ id
// ---------------------------------------------------------------------------
const nameKey = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

/** Judul paket tidak wajib unik. Judul yang ambigu ditulis sebagai slug, yang pasti unik. */
export function packageLabels(packages: BankPackage[]): Map<string, string> {
  return new Map(
    packages.map((p) => {
      const key = nameKey(p.title);
      const ambiguous =
        !key || /[|\r\n]/.test(p.title) || packages.some((o) => o.id !== p.id && (nameKey(o.title) === key || o.slug === key));
      return [p.id, ambiguous ? p.slug : p.title.trim()];
    }),
  );
}

function resolvePackages(cell: string, packages: BankPackage[]): { ids: string[]; messages: string[] } {
  const ids = new Set<string>();
  const messages: string[] = [];
  for (const name of cell.split(/[|\r\n]+/).map((s) => s.trim()).filter(Boolean)) {
    const key = nameKey(name);
    const bySlug = packages.filter((p) => p.slug === key);
    const found = bySlug.length ? bySlug : packages.filter((p) => nameKey(p.title) === key);
    if (found.length === 1) ids.add(found[0].id);
    else if (found.length === 0) messages.push(`Paket "${name}" tidak ditemukan. Lihat sheet Daftar Paket untuk nama yang benar.`);
    else messages.push(`Ada ${found.length} paket bernama "${name}". Tulis slug-nya: ${found.map((p) => p.slug).join(" atau ")}.`);
  }
  return { ids: [...ids], messages };
}

// ---------------------------------------------------------------------------
// Unduh
// ---------------------------------------------------------------------------
const BANK_GUIDE: [string, string][] = [
  ["paket", 'Nama paket tempat soal ini dipasang. Lebih dari satu paket: pisahkan dengan tanda | (contoh: "Paket A | Paket B"). Kosong = hanya di bank soal. Nama harus sama dengan sheet Daftar Paket.'],
  ...COLUMN_GUIDE,
  ["kesulitan", "sedang, sulit, atau sangat_sulit. Kosong = tidak diubah (soal baru: sedang)."],
  ["status", "aktif atau nonaktif. Kosong = tidak diubah (soal baru: aktif)."],
  ["id_soal", "JANGAN DIUBAH. Penanda soal lama agar diperbarui di tempat dan riwayat peserta tetap utuh. Kosongkan untuk soal baru."],
  ["", ""],
  ["Merevisi soal", "Ubah langsung di barisnya. Untuk mengganti gambar: tempel gambar baru dengan pojok kiri atas di sel itu (gambar lama boleh dihapus). Untuk menghapus gambar: kosongkan isi selnya, bukan hanya gambarnya."],
  ["Menambah soal", "Tambah baris baru, isi kolom paket, dan kosongkan id_soal. Bila menyalin baris lama, id_soal hasil salinan wajib dihapus."],
  ["Menghapus soal", "Hapus barisnya. Soal dilepas dari paket; bila tidak dipakai paket lain, soal dihapus (atau dinonaktifkan bila pernah dikerjakan peserta)."],
  ["Paket yang diganti", "Hanya paket yang disebut di kolom paket. Paket yang tidak disebut sama sekali tidak diubah. Soal tanpa paket yang barisnya dihapus juga tidak diubah."],
  ["Catatan", "Bila ada satu baris yang salah, tidak ada yang disimpan. Maksimal 10.000 soal dan 20 MB per file."],
  ["", "Setelah unggahan berhasil, unduh file baru sebelum merevisi lagi agar id_soal untuk soal baru ikut tercatat."],
  ["", "URL di bawah gambar adalah penentu gambar soal. Untuk memakai gambar yang sama di soal lain, salin selnya (berisi URL)."],
  ...IMAGE_GUIDE.slice(0, 2),
];

const PX = 9525; // EMU per piksel
const IMAGE_COL_WIDTH = 24; // ≈ 173 piksel
const IMAGE_BOX = { w: 161, h: 96 };

/**
 * @param images URL → isi gambar, ditaruh di atas selnya. URL tetap ditulis di sel dan itulah yang
 * dibaca saat diunggah. ("Place in Cell" tidak dipakai: Excel 2019 menampilkannya sebagai #VALUE!.)
 */
export async function buildBankWorkbook(
  data: BankExport,
  images: Map<string, EmbeddedImage> = new Map(),
): Promise<Uint8Array<ArrayBuffer>> {

  const wb = new ExcelJS.Workbook();
  wb.creator = "AyoASN";
  const labels = packageLabels(data.packages);

  const sheet = wb.addWorksheet("Soal", { views: [{ state: "frozen", xSplit: 1, ySplit: 1 }] });
  // Format teks (@) mencegah Excel mengubah isian seperti "1/2" menjadi tanggal atau "=…" menjadi rumus.
  const style: Partial<ExcelJS.Style> = { numFmt: "@", alignment: { vertical: "top", wrapText: true } };
  sheet.columns = BANK_COLUMNS.map((key) => ({
    header: key,
    key,
    width: key === "paket" ? 34 : key === "id_soal" ? 38 : key === "kesulitan" ? 14 : key.startsWith("gambar") ? IMAGE_COL_WIDTH : columnWidth(key),
    style,
  }));
  const imageIds = new Map<string, number>();
  for (const q of data.questions) {
    const row: Partial<Record<(typeof BANK_COLUMNS)[number], string>> = {
      paket: q.package_ids.map((id) => labels.get(id) ?? "").filter(Boolean).join(" | "),
      subtes: q.subtest,
      topik: q.topic ?? "",
      soal: q.body,
      gambar: q.image_url ?? "",
      pembahasan: q.explanation ?? "",
      kesulitan: q.difficulty,
      status: q.is_active ? "aktif" : "nonaktif",
      id_soal: q.id,
    };
    for (const o of q.options) {
      const x = o.label.toLowerCase() as "a" | "b" | "c" | "d" | "e";
      row[`opsi_${x}`] = o.body;
      row[`gambar_${x}`] = o.image_url ?? "";
      if (q.subtest === "TKP") row[`bobot_${x}`] = o.weight == null ? "" : String(o.weight);
      else if (o.is_correct) row.kunci = o.label;
    }
    const added = sheet.addRow(row);
    let hasImage = false;
    for (const key of BANK_COLUMNS) {
      const url = row[key];
      const img = key.startsWith("gambar") && url ? images.get(url) : undefined;
      if (!img || !url) continue;
      const cell = added.getCell(key);
      cell.font = { size: 8, color: { argb: "FF94A3B8" } };
      cell.alignment = { vertical: "bottom", horizontal: "fill" }; // satu baris URL di bawah gambar
      let imageId = imageIds.get(url);
      if (imageId === undefined) {
        // ExcelJS hanya mengenal png/jpeg/gif di tipenya, tetapi menulis ekstensi apa adanya.
        imageId = wb.addImage({
          buffer: Buffer.from(img.data) as unknown as ExcelJS.Buffer,
          extension: (img.ext === "jpg" ? "jpeg" : img.ext) as "png",
        });
        imageIds.set(url, imageId);
      }
      const size = imageSize(img.data) ?? IMAGE_BOX;
      const scale = Math.min(1, IMAGE_BOX.w / size.w, IMAGE_BOX.h / size.h);
      const at = { nativeCol: Number(cell.col) - 1, nativeRow: added.number - 1 };
      sheet.addImage(imageId, {
        tl: { ...at, nativeColOff: 6 * PX, nativeRowOff: 4 * PX },
        br: { ...at, nativeColOff: Math.round(6 + size.w * scale) * PX, nativeRowOff: Math.round(4 + size.h * scale) * PX },
        editAs: "twoCell", // ikut pindah & hilang bersama barisnya
      } as unknown as ExcelJS.ImageRange);
      hasImage = true;
    }
    if (hasImage) {
      // Tinggi baris harus eksplisit agar gambar terlihat, tetapi tetap cukup untuk teks terpanjang.
      const lines = Math.max(
        ...BANK_COLUMNS.filter((k) => !k.startsWith("gambar")).map((k) =>
          (row[k] ?? "").split("\n").reduce((n, l) => n + Math.max(1, Math.ceil(l.length / columnWidth(k))), 0),
        ),
      );
      added.height = Math.min(409, Math.max(90, lines * 15));
    }
  }
  const header = sheet.getRow(1);
  header.font = { bold: true, color: { argb: "FFFFFFFF" } };
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E06AA" } };
  sheet.getColumn("id_soal").font = { color: { argb: "FF94A3B8" } };
  header.getCell("id_soal").font = { bold: true, color: { argb: "FFFFFFFF" } };
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: data.questions.length + 1, column: BANK_COLUMNS.length } };

  const lists: [(typeof BANK_COLUMNS)[number], string][] = [
    ["subtes", "TWK,TIU,TKP"],
    ["kesulitan", QUESTION_DIFFICULTIES.join(",")],
    ["status", "aktif,nonaktif"],
  ];
  const lastRow = data.questions.length + 500; // sisakan baris untuk soal tambahan
  for (const [key, values] of lists) {
    const col = sheet.getColumn(key).letter;
    // Satu aturan untuk seluruh rentang; tipe ExcelJS tidak memuat `dataValidations`.
    (sheet as unknown as { dataValidations: { add(range: string, v: ExcelJS.DataValidation): void } }).dataValidations.add(
      `${col}2:${col}${lastRow}`,
      { type: "list", allowBlank: true, formulae: [`"${values}"`] },
    );
  }

  const list = wb.addWorksheet("Daftar Paket");
  list.columns = [
    { header: "Nama untuk kolom paket", key: "label", width: 50 },
    { header: "Slug", key: "slug", width: 40 },
    { header: "Jumlah soal saat diunduh", key: "n", width: 26 },
  ];
  list.getRow(1).font = { bold: true };
  for (const p of data.packages) {
    list.addRow({ label: labels.get(p.id), slug: p.slug, n: data.questions.filter((q) => q.package_ids.includes(p.id)).length });
  }

  const guide = wb.addWorksheet("Petunjuk");
  guide.columns = [
    { header: "Kolom", key: "k", width: 22 },
    { header: "Keterangan", key: "v", width: 110, style: { alignment: { vertical: "top", wrapText: true } } },
  ];
  guide.getRow(1).font = { bold: true };
  for (const [k, v] of BANK_GUIDE) guide.addRow({ k, v });

  const info = wb.addWorksheet(INFO_SHEET);
  info.columns = [{ width: 22 }, { width: 40, style: { numFmt: "@" } }];
  info.addRow(["Diunduh pada", data.exported_at]);
  info.addRow(["Keterangan", "Jangan diubah. Dipakai untuk mendeteksi soal yang diubah di web setelah file ini diunduh."]);

  const imageInfo = wb.addWorksheet(IMAGE_SHEET, { state: "hidden" });
  imageInfo.addRow(["sha256", "url"]);
  for (const url of imageIds.keys()) imageInfo.addRow([imageHash(images.get(url)!.data), url]);

  const xlsx = new Uint8Array(await wb.xlsx.writeBuffer());
  if (imageIds.size === 0) return Uint8Array.from(xlsx);
  // Larang Excel mengompres ulang gambar saat menyimpan, agar gambar bawaan tetap dikenali.
  const zip = await JSZip.loadAsync(xlsx);
  const path = "xl/workbook.xml";
  zip.file(path, (await zip.file(path)!.async("string")).replace(/<workbookPr\b/, '$& autoCompressPictures="0"'));
  return Uint8Array.from(await zip.generateAsync({ type: "uint8array", compression: "DEFLATE" }));
}

/** Ukuran asli gambar PNG/JPG, atau null. */
function imageSize(b: Uint8Array): { w: number; h: number } | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.length > 24 && b[0] === 0x89) return { w: v.getUint32(16), h: v.getUint32(20) };
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  for (let i = 2; i + 9 < b.length && b[i] === 0xff; i += 2 + v.getUint16(i + 2)) {
    const m = b[i + 1];
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { w: v.getUint16(i + 7), h: v.getUint16(i + 5) };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Unggah
// ---------------------------------------------------------------------------
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

const cellsOf = (values: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(values).map(([k, v]) => [normalizeHeader(k), v == null ? "" : String(v).trim()]));

/** true bila file berasal dari unduhan bank soal (bukan template import biasa). */
export function isBankFile(records: SheetRecord[]): boolean {
  return records.some((r) => Object.keys(r.values).some((k) => normalizeHeader(k) === "id_soal"));
}

export function parseBankRecords(
  records: SheetRecord[],
  packages: BankPackage[],
): { rows: BankRow[]; errors: ImportRowError[]; missingColumns: string[] } {
  const parsed = parseImportRecords(records);
  const cells = new Map(records.map((r) => [r.row, cellsOf(r.values)]));
  const headers = new Set([...cells.values()].flatMap((c) => Object.keys(c)));
  const missingColumns = [...(headers.has("paket") ? [] : ["paket"]), ...parsed.missingColumns];
  if (missingColumns.length) return { rows: [], errors: [], missingColumns };

  const errors = new Map(parsed.errors.map((e) => [e.row, [...e.messages]]));
  const valid = new Map(parsed.rows.map((r) => [r.row, r]));
  const rows: BankRow[] = [];
  const idRow = new Map<string, number>();

  for (const { row } of records) {
    const c = cells.get(row)!;
    if (Object.values(c).every((v) => v === "")) continue;
    const messages: string[] = [];

    const { ids: package_ids, messages: packageMessages } = resolvePackages(c.paket, packages);
    messages.push(...packageMessages);

    const id = (c.id_soal ?? "").toLowerCase() || null;
    if (id && !UUID.test(id)) messages.push("id_soal tidak valid. Kembalikan seperti di file unduhan, atau kosongkan untuk soal baru.");
    else if (id && idRow.has(id)) {
      messages.push(`id_soal sama dengan baris ${idRow.get(id)}. Kosongkan id_soal bila baris ini soal baru.`);
    } else if (id) idRow.set(id, row);

    const level = normalizeHeader(c.kesulitan ?? "");
    const difficulty = QUESTION_DIFFICULTIES.find((d) => d === level) ?? null;
    if (level && !difficulty) messages.push("Kolom kesulitan harus sedang, sulit, atau sangat_sulit.");

    const status = (c.status ?? "").toLowerCase();
    if (status && status !== "aktif" && status !== "nonaktif") messages.push("Kolom status harus aktif atau nonaktif.");

    // Sel berformat tanggal, mis. opsi "1/2" yang diketik di sel tanpa format teks.
    const dated = Object.entries(c).filter(([, v]) => /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v));
    if (dated.length) {
      messages.push(`Kolom ${dated.map(([k]) => k).join(", ")} berubah menjadi tanggal. Ubah format selnya ke Teks lalu ketik ulang.`);
    }

    if (messages.length) errors.set(row, [...(errors.get(row) ?? []), ...messages]);
    const q = valid.get(row);
    if (q && !errors.has(row)) {
      rows.push({ ...q, id, package_ids, difficulty, is_active: status ? status === "aktif" : null });
    }
  }

  return {
    rows,
    errors: [...errors].map(([row, messages]) => ({ row, messages })).sort((a, b) => a.row - b.row),
    missingColumns: [],
  };
}

/**
 * Soal yang isinya sama persis di dalam satu file. Baris baru (tanpa id_soal) yang menggandakan
 * baris lain ditolak; duplikat yang memang sudah ada di bank soal hanya dilaporkan.
 */
export function findDuplicateRows(rows: BankRow[]): { errors: ImportRowError[]; existing: [number, number][] } {
  const first = new Map<string, number>();
  const errors: ImportRowError[] = [];
  const existing: [number, number][] = [];
  // Baris ber-id didahulukan agar yang ditandai salah selalu baris barunya.
  for (const r of [...rows].sort((a, b) => Number(!a.id) - Number(!b.id) || a.row - b.row)) {
    const key = JSON.stringify([r.subtest, r.body, r.image_url, r.options]);
    const other = first.get(key);
    if (other === undefined) first.set(key, r.row);
    else if (r.id) existing.push([other, r.row]);
    else {
      errors.push({
        row: r.row,
        messages: [`Soal sama persis dengan baris ${other}. Cukup satu baris; tulis semua paketnya di kolom paket, dipisah tanda |.`],
      });
    }
  }
  return { errors: errors.sort((a, b) => a.row - b.row), existing };
}
