// Membaca file Excel (.xlsx) atau CSV menjadi baris data. Hanya dipakai di server.
//
// Gambar di dalam .xlsx ikut dibaca, baik yang mengambang di atas sel (Insert → Picture →
// Place over Cells) maupun yang ditempatkan di dalam sel (Place in Cell, Excel 365).
// Sel tujuannya diisi token EMBEDDED_IMAGE_PREFIX + kunci; gambar asli dikembalikan di
// `images` dan baru diunggah ke Storage saat soal disimpan.
import ExcelJS from "exceljs";
import JSZip from "jszip";
import Papa from "papaparse";
import { COLUMN_ALIASES, MAX_IMPORT_ROWS, normalizeHeader, type SheetRecord } from "./question-input.ts";

export const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
/** File .xlsx boleh lebih besar karena bisa memuat gambar. */
export const MAX_XLSX_BYTES = 20 * 1024 * 1024;
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
/** Placeholder URL (domain .invalid tidak pernah ada) untuk gambar yang belum diunggah. */
export const EMBEDDED_IMAGE_PREFIX = "https://gambar-excel.invalid/";

export class ImportFileError extends Error {}

export interface EmbeddedImage {
  data: Uint8Array;
  ext: "png" | "jpg" | "gif" | "webp";
  contentType: string;
}

export interface ImportFile {
  records: SheetRecord[];
  /** Kunci = token yang tertulis di sel (EMBEDDED_IMAGE_PREFIX + id). */
  images: Map<string, EmbeddedImage>;
}

export function detectFormat(filename: string): "xlsx" | "csv" | null {
  const name = filename.toLowerCase();
  if (name.endsWith(".xlsx")) return "xlsx";
  if (name.endsWith(".csv")) return "csv";
  return null;
}

export async function readImportFile(data: ArrayBuffer, filename: string): Promise<ImportFile> {
  const format = detectFormat(filename);
  if (!format) throw new ImportFileError("Format file harus .xlsx atau .csv.");
  if (data.byteLength === 0) throw new ImportFileError("File kosong.");
  if (format === "csv" && data.byteLength > MAX_IMPORT_BYTES) throw new ImportFileError("Ukuran file CSV maksimal 5 MB.");
  if (format === "xlsx" && data.byteLength > MAX_XLSX_BYTES) {
    throw new ImportFileError("Ukuran file Excel maksimal 20 MB (termasuk gambar).");
  }

  const file = format === "xlsx" ? await readXlsx(data) : { records: readCsv(data), images: new Map() };
  if (file.records.length === 0) throw new ImportFileError("Tidak ada baris data di bawah header.");
  if (file.records.length > MAX_IMPORT_ROWS) {
    throw new ImportFileError(`Maksimal ${MAX_IMPORT_ROWS.toLocaleString("id-ID")} soal per sekali impor.`);
  }
  return file;
}

export async function readSpreadsheet(data: ArrayBuffer, filename: string): Promise<SheetRecord[]> {
  return (await readImportFile(data, filename)).records;
}

async function readXlsx(data: ArrayBuffer): Promise<ImportFile> {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(data);
  } catch {
    throw new ImportFileError("File Excel tidak bisa dibaca. Pastikan formatnya .xlsx (bukan .xls lama).");
  }
  // Pakai sheet bernama "Soal" bila ada, selain itu sheet pertama.
  const sheet = workbook.getWorksheet("Soal") ?? workbook.worksheets[0];
  if (!sheet) throw new ImportFileError("File Excel tidak memiliki sheet.");

  let headers: string[] | null = null;
  const byRow = new Map<number, SheetRecord>();
  sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    const cells: string[] = [];
    row.eachCell({ includeEmpty: true }, (cell, col) => {
      cells[col - 1] = cellText(cell);
    });
    if (!headers) {
      headers = Array.from(cells, (c) => c ?? "");
      return;
    }
    const values: Record<string, string> = {};
    headers.forEach((h, i) => {
      if (h) values[h] = cells[i] ?? "";
    });
    byRow.set(rowNumber, { row: rowNumber, values });
  });
  if (!headers) throw new ImportFileError("Sheet kosong.");
  const headerList: string[] = headers;

  // --- Gambar ---------------------------------------------------------------
  const placed: { row: number; col: number; key: string; media: Uint8Array }[] = [];
  for (const img of sheet.getImages()) {
    const tl = img.range.tl;
    const media = workbook.getImage(Number(img.imageId));
    if (!media?.buffer) continue;
    placed.push({ row: Math.floor(tl.nativeRow) + 1, col: Math.floor(tl.nativeCol) + 1, key: `f${img.imageId}`, media: media.buffer as unknown as Uint8Array });
  }
  placed.push(...(await readInCellImages(data, sheet.name)));

  const images = new Map<string, EmbeddedImage>();
  for (const p of placed.sort((a, b) => a.row - b.row || a.col - b.col)) {
    if (p.row <= 1) continue; // gambar di baris header diabaikan
    const where = `Baris ${p.row}`;
    if (p.media.byteLength > MAX_IMAGE_BYTES) throw new ImportFileError(`${where}: ukuran gambar maksimal 2 MB.`);
    const type = sniffImage(p.media);
    if (!type) throw new ImportFileError(`${where}: format gambar harus PNG atau JPG (juga GIF/WEBP).`);

    const column = imageColumn(headerList, headerList[p.col - 1] ?? "");
    let record = byRow.get(p.row);
    if (!record) {
      record = { row: p.row, values: {} };
      byRow.set(p.row, record);
    }
    const existing = record.values[column];
    if (typeof existing === "string" && existing.trim() !== "") {
      throw new ImportFileError(
        existing.startsWith(EMBEDDED_IMAGE_PREFIX)
          ? `${where}: kolom ${column} berisi lebih dari satu gambar. Sisakan satu gambar per sel.`
          : `${where}: kolom ${column} sudah berisi URL sekaligus gambar. Pilih salah satu.`,
      );
    }
    const token = `${EMBEDDED_IMAGE_PREFIX}${p.key}`;
    record.values[column] = token;
    images.set(token, { data: p.media, ...type });
  }

  const records = [...byRow.values()].sort((a, b) => a.row - b.row);
  return { records, images };
}

/**
 * Kolom tujuan gambar menurut kolom tempat gambar diletakkan:
 * gambar / gambar_a… tetap; opsi_a… → gambar_a…; kolom lain (soal, dsb.) → gambar soal.
 */
function imageColumn(headers: string[], header: string): string {
  const h = normalizeHeader(header);
  const canonicalOf = (n: string) => Object.keys(COLUMN_ALIASES).find((c) => COLUMN_ALIASES[c].includes(n));
  const canonical = canonicalOf(h);
  let target = "gambar";
  if (canonical === "gambar" || canonical?.startsWith("gambar_")) target = canonical;
  else if (canonical?.startsWith("opsi_")) target = `gambar_${canonical.slice(5)}`;
  // Pakai nama header yang sudah ada di sheet (bisa berupa alias), selain itu nama baku.
  return headers.find((x) => x && COLUMN_ALIASES[target].includes(normalizeHeader(x))) ?? target;
}

function sniffImage(b: Uint8Array): Omit<EmbeddedImage, "data"> | null {
  const at = (i: number, ...bytes: number[]) => bytes.every((x, j) => b[i + j] === x);
  if (at(0, 0x89, 0x50, 0x4e, 0x47)) return { ext: "png", contentType: "image/png" };
  if (at(0, 0xff, 0xd8, 0xff)) return { ext: "jpg", contentType: "image/jpeg" };
  if (at(0, 0x47, 0x49, 0x46, 0x38)) return { ext: "gif", contentType: "image/gif" };
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return { ext: "webp", contentType: "image/webp" };
  return null;
}

// ---------------------------------------------------------------------------
// Gambar "Place in Cell" (Excel 365). ExcelJS belum mendukungnya, jadi dibaca
// langsung dari XML: sel (vm) → metadata.xml → richData → media.
// ---------------------------------------------------------------------------
const attr = (tag: string, name: string) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];
const tags = (xml: string, name: string) => [...xml.matchAll(new RegExp(`<${name}\\b[^>]*?/?>`, "g"))].map((m) => m[0]);
const blocks = (xml: string, name: string) =>
  [...xml.matchAll(new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`, "g"))].map((m) => ({ open: m[0], body: m[1] }));
const unescapeXml = (s: string) =>
  s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

function resolvePath(baseDir: string, target: string): string {
  if (target.startsWith("/")) return target.slice(1);
  const parts = `${baseDir}/${target}`.split("/");
  const out: string[] = [];
  for (const p of parts) {
    if (p === "..") out.pop();
    else if (p && p !== ".") out.push(p);
  }
  return out.join("/");
}

function relTargets(relsXml: string): Map<string, string> {
  return new Map(tags(relsXml, "Relationship").map((t) => [attr(t, "Id") ?? "", unescapeXml(attr(t, "Target") ?? "")]));
}

function decodeCellRef(ref: string): { row: number; col: number } | null {
  const m = ref.match(/^([A-Z]+)(\d+)$/);
  if (!m) return null;
  let col = 0;
  for (const ch of m[1]) col = col * 26 + (ch.charCodeAt(0) - 64);
  return { row: Number(m[2]), col };
}

async function readInCellImages(
  data: ArrayBuffer,
  sheetName: string,
): Promise<{ row: number; col: number; key: string; media: Uint8Array }[]> {
  try {
    const zip = await JSZip.loadAsync(data);
    const text = async (p: string) => (await zip.file(p)?.async("string")) ?? "";
    const richValues = await text("xl/richData/rdrichvalue.xml");
    if (!richValues) return [];

    // Lokasi XML sheet yang dipakai.
    const sheetTag = tags(await text("xl/workbook.xml"), "sheet").find((t) => unescapeXml(attr(t, "name") ?? "") === sheetName);
    const sheetRid = sheetTag?.match(/\s[\w]+:id="([^"]*)"/)?.[1];
    const sheetTarget = sheetRid && relTargets(await text("xl/_rels/workbook.xml.rels")).get(sheetRid);
    if (!sheetTarget) return [];
    const sheetXml = await text(resolvePath("xl", sheetTarget));

    // vm (1-based) → indeks rich value.
    const metadata = await text("xl/metadata.xml");
    const valueMeta = blocks(metadata, "valueMetadata")[0]?.body ?? "";
    const rcIndex = blocks(valueMeta, "bk").map((b) => Number(attr(tags(b.body, "rc")[0] ?? "", "v")));
    const future = blocks(metadata, "futureMetadata").find((b) => attr(b.open, "name") === "XLRICHVALUE")?.body ?? "";
    const rvIndex = blocks(future, "bk").map((b) => Number(attr(tags(b.body, "xlrd:rvb")[0] ?? "", "i")));

    // Rich value → indeks relasi gambar.
    const structures = blocks(await text("xl/richData/rdrichvaluestructure.xml"), "s").map((s) =>
      tags(s.body, "k").map((k) => attr(k, "n")),
    );
    const values = blocks(richValues, "rv").map((rv) => {
      const keys = structures[Number(attr(rv.open, "s"))] ?? [];
      const pos = keys.indexOf("_rvRel:LocalImageIdentifier");
      const vs = blocks(rv.body, "v").map((v) => v.body);
      return pos >= 0 ? Number(vs[pos]) : NaN;
    });

    // Relasi → file media.
    const relIds = tags(await text("xl/richData/richValueRel.xml"), "rel").map((t) => t.match(/\s[\w]+:id="([^"]*)"/)?.[1] ?? "");
    const relMap = relTargets(await text("xl/richData/_rels/richValueRel.xml.rels"));

    const out: { row: number; col: number; key: string; media: Uint8Array }[] = [];
    for (const c of tags(sheetXml, "c")) {
      const vm = Number(attr(c, "vm"));
      const pos = decodeCellRef(attr(c, "r") ?? "");
      if (!vm || !pos) continue;
      const rv = rvIndex[rcIndex[vm - 1]];
      const target = relMap.get(relIds[values[rv]]);
      if (!target) continue;
      const path = resolvePath("xl/richData", target);
      const media = await zip.file(path)?.async("uint8array");
      if (media) out.push({ ...pos, key: `c${path.replace(/[^a-z0-9]+/gi, "-")}`, media });
    }
    return out;
  } catch {
    // Struktur tak dikenal: abaikan, sel tetap terbaca seperti biasa (kosong).
    return [];
  }
}

function cellText(cell: ExcelJS.Cell): string {
  const v = cell.value;
  if (v == null) return "";
  if (typeof v === "object") {
    if ("richText" in v) return v.richText.map((t) => t.text).join("");
    if ("result" in v) return v.result == null || typeof v.result === "object" ? "" : String(v.result);
    if ("text" in v) return String(v.text);
    if ("error" in v) return ""; // mis. #VALUE! pada sel berisi gambar (Place in Cell)
    if (v instanceof Date) return v.toISOString();
  }
  return String(v);
}

function readCsv(data: ArrayBuffer): SheetRecord[] {
  const text = new TextDecoder("utf-8").decode(data).replace(/^﻿/, "");
  // Baris kosong tidak dilewati di sini agar nomor baris tetap sama dengan di file.
  const result = Papa.parse<Record<string, string>>(text, { header: true, skipEmptyLines: false });
  const fatal = result.errors.find((e) => e.type === "Quotes");
  if (fatal) {
    throw new ImportFileError(`CSV tidak valid di sekitar baris ${(fatal.row ?? 0) + 2}: tanda kutip tidak ditutup.`);
  }
  return result.data
    .map((values, i) => ({ row: i + 2, values }))
    .filter((r) => Object.values(r.values).some((v) => typeof v === "string" && v.trim() !== ""));
}
