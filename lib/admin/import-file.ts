// Membaca file Excel (.xlsx) atau CSV menjadi baris data. Hanya dipakai di server.
//
// Gambar di dalam .xlsx ikut dibaca:
//  - gambar mengambang di atas sel (Insert → Picture → Place over Cells, tempel biasa,
//    juga file buatan openpyxl/Google Sheets/LibreOffice),
//  - gambar di dalam sel (Place in Cell, Excel 365),
//  - gambar di dalam sel WPS Office (rumus =DISPIMG(...)).
// Sel tujuannya diisi token EMBEDDED_IMAGE_PREFIX + kunci; gambar asli dikembalikan di
// `images` dan baru diunggah ke Storage saat soal disimpan.
//
// Bagian gambar dibaca langsung dari XML (bukan lewat ExcelJS): ExcelJS hanya mengenali
// XML gambar berprefix `xdr:` dan gagal membuka seluruh file bila ditulis aplikasi lain.
import { createHash } from "node:crypto";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import Papa from "papaparse";
import { COLUMN_ALIASES, MAX_IMPORT_ROWS, normalizeHeader, type SheetRecord } from "./question-input.ts";

export const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
/** File .xlsx boleh lebih besar karena bisa memuat gambar. */
export const MAX_XLSX_BYTES = 20 * 1024 * 1024;
/** Batas isi .xlsx setelah diekstrak, agar file kecil yang mengembang (zip bomb) tidak menghabiskan memori server. */
export const MAX_UNZIPPED_BYTES = 150 * 1024 * 1024;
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
  /** Isi sheet INFO_SHEET sel B1: waktu bank soal diunduh. Null bila bukan file unduhan bank soal. */
  exportedAt: string | null;
  bankImages: BankImageNotes;
}

/** Hal tentang gambar bawaan file bank soal yang perlu diketahui admin (nomor baris). */
export interface BankImageNotes {
  /** Gambar bawaan berada di atas sel yang kosong: diabaikan, karena selnya yang menentukan. */
  overEmptyCell: number[];
  /** Gambarnya sudah tidak ada di file, tetapi URL-nya masih tertulis di sel: gambar tetap dipakai. */
  pictureMissing: number[];
}

/** Sheet tersembunyi pada file bank soal: sha256 & URL tiap gambar yang ikut diunduh. */
export const IMAGE_SHEET = "Info Gambar";

export const imageHash = (data: Uint8Array) => createHash("sha256").update(data).digest("hex");

/** Sheet penanda waktu unduh pada file bank soal (lihat question-bank.ts). */
export const INFO_SHEET = "Info";

export function detectFormat(filename: string): "xlsx" | "csv" | null {
  const name = filename.toLowerCase();
  if (name.endsWith(".xlsx")) return "xlsx";
  if (name.endsWith(".csv")) return "csv";
  return null;
}

const noNotes = (): BankImageNotes => ({ overEmptyCell: [], pictureMissing: [] });

export async function readImportFile(
  data: ArrayBuffer,
  filename: string,
  maxRows: number = MAX_IMPORT_ROWS,
): Promise<ImportFile> {
  const format = detectFormat(filename);
  if (!format) throw new ImportFileError("Format file harus .xlsx atau .csv.");
  if (data.byteLength === 0) throw new ImportFileError("File kosong.");
  if (format === "csv" && data.byteLength > MAX_IMPORT_BYTES) throw new ImportFileError("Ukuran file CSV maksimal 5 MB.");
  if (format === "xlsx" && data.byteLength > MAX_XLSX_BYTES) {
    throw new ImportFileError("Ukuran file Excel maksimal 20 MB (termasuk gambar).");
  }

  const file = format === "xlsx" ? await readXlsx(data) : { records: readCsv(data), images: new Map(), exportedAt: null, bankImages: noNotes() };
  if (file.records.length === 0) throw new ImportFileError("Tidak ada baris data di bawah header.");
  if (file.records.length > maxRows) {
    throw new ImportFileError(`Maksimal ${maxRows.toLocaleString("id-ID")} soal per sekali impor.`);
  }
  return file;
}

export async function readSpreadsheet(data: ArrayBuffer, filename: string): Promise<SheetRecord[]> {
  return (await readImportFile(data, filename)).records;
}

const UNREADABLE = "File Excel tidak bisa dibaca. Pastikan formatnya .xlsx (bukan .xls lama).";

async function readXlsx(data: ArrayBuffer): Promise<ImportFile> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(data);
  } catch {
    throw new ImportFileError(UNREADABLE);
  }
  const unzipped = Object.values(zip.files).reduce(
    (sum, f) => sum + ((f as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize ?? 0),
    0,
  );
  if (unzipped > MAX_UNZIPPED_BYTES) throw new ImportFileError("Isi file Excel terlalu besar setelah diekstrak.");
  const sheets = await listSheets(zip);
  // Pakai sheet bernama "Soal" bila ada, selain itu sheet pertama.
  const target = sheets.find((s) => s.name === "Soal") ?? sheets[0];
  if (!target) throw new ImportFileError("File Excel tidak memiliki sheet.");

  const placed = await readImages(zip, target.path);

  // ExcelJS cukup membaca isi sel: buang gambar (drawing) beserta referensinya.
  for (const s of sheets) {
    const xml = await zip.file(s.path)?.async("string");
    if (xml) zip.file(s.path, xml.replace(/<(?:\w+:)?drawing\b[^>]*\/>/g, ""));
  }
  zip.remove("xl/drawings");
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(await zip.generateAsync({ type: "arraybuffer" }));
  } catch {
    throw new ImportFileError(UNREADABLE);
  }
  const sheet = workbook.getWorksheet(target.name) ?? workbook.worksheets[0];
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

  // File bank soal: gambar yang ikut diunduh (hash → URL). URL di sel yang menentukan gambar soal;
  // gambarnya sendiri bisa bergeser saat baris dihapus/diurutkan, jadi letaknya tidak dipercaya.
  const known = new Map<string, string>();
  workbook.getWorksheet(IMAGE_SHEET)?.eachRow((row) => {
    const [hash, url] = [1, 2].map((n) => cellText(row.getCell(n)).trim());
    if (/^https?:\/\//.test(url)) known.set(hash, url);
  });
  const knownUrls = new Set(known.values());
  const idHeader = headerList.find((h) => normalizeHeader(h) === "id_soal");
  const present = new Set<string>();
  const notes = noNotes();

  const images = new Map<string, EmbeddedImage>();
  for (const p of placed.sort((a, b) => a.row - b.row || a.col - b.col)) {
    if (p.row <= 1) continue; // gambar di baris header diabaikan
    const where = `Baris ${p.row}`;
    if (p.media.byteLength > MAX_IMAGE_BYTES) throw new ImportFileError(`${where}: ukuran gambar maksimal 2 MB.`);
    const type = sniffImage(p.media);
    if (!type) throw new ImportFileError(`${where}: format gambar harus PNG atau JPG (juga GIF/WEBP).`);

    const sourceHeader = headerList[p.col - 1] ?? "";
    const column = imageColumn(headerList, sourceHeader);
    let record = byRow.get(p.row);
    if (!record) {
      record = { row: p.row, values: {} };
      byRow.set(p.row, record);
    }
    // Gambar di dalam sel: isi sel itu sendiri (#VALUE! / rumus DISPIMG) bukan data.
    if (p.inCell && sourceHeader) record.values[sourceHeader] = "";
    const existing = record.values[column];
    const hash = known.size > 0 ? imageHash(p.media) : "";
    const knownUrl = known.get(hash);
    if (knownUrl) {
      present.add(hash);
      if (typeof existing === "string" && existing.trim() !== "") continue;
      // Sel kosong: gambar di dalam sel, atau disalin admin ke baris soal baru → pakai. Selain itu abaikan.
      if (p.inCell || !idHeader || !record.values[idHeader]) record.values[column] = knownUrl;
      else notes.overEmptyCell.push(p.row);
      continue;
    }
    const replaces = typeof existing === "string" && knownUrls.has(existing.trim()); // gambar baru menggantikan bawaan
    if (!replaces && typeof existing === "string" && existing.trim() !== "") {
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
  const infoCell = workbook.getWorksheet(INFO_SHEET)?.getCell("B1");
  const exportedAt = infoCell ? cellText(infoCell).trim() : "";
  // Gambar bawaan yang dihapus admin tanpa mengosongkan selnya.
  if (known.size > 0) {
    const missing = new Set([...known].filter(([hash]) => !present.has(hash)).map(([, url]) => url));
    for (const r of records) {
      if (Object.values(r.values).some((v) => typeof v === "string" && missing.has(v.trim()))) notes.pictureMissing.push(r.row);
    }
  }
  return { records, images, exportedAt: Number.isNaN(Date.parse(exportedAt)) ? null : exportedAt, bankImages: notes };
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

export function sniffImage(b: Uint8Array): Omit<EmbeddedImage, "data"> | null {
  const at = (i: number, ...bytes: number[]) => bytes.every((x, j) => b[i + j] === x);
  if (at(0, 0x89, 0x50, 0x4e, 0x47)) return { ext: "png", contentType: "image/png" };
  if (at(0, 0xff, 0xd8, 0xff)) return { ext: "jpg", contentType: "image/jpeg" };
  if (at(0, 0x47, 0x49, 0x46, 0x38)) return { ext: "gif", contentType: "image/gif" };
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return { ext: "webp", contentType: "image/webp" };
  return null;
}

// ---------------------------------------------------------------------------
// Pembacaan XML di dalam .xlsx. Nama elemen/atribut boleh berprefix apa saja
// (xdr:, a:, r:, …) atau tanpa prefix sama sekali.
// ---------------------------------------------------------------------------
const NS = "(?:[\\w.-]+:)?";
const attr = (tag: string, name: string) => tag.match(new RegExp(`\\s${NS}${name}="([^"]*)"`))?.[1];
const tags = (xml: string, name: string) => [...xml.matchAll(new RegExp(`<${NS}${name}\\b[^>]*?/?>`, "g"))].map((m) => m[0]);
const blocks = (xml: string, name: string) =>
  [...xml.matchAll(new RegExp(`(<${NS}${name}\\b[^>]*>)([\\s\\S]*?)</${NS}${name}>`, "g"))].map((m) => ({
    open: m[1],
    body: m[2],
  }));
const unescapeXml = (s: string) =>
  s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

function resolvePath(baseDir: string, target: string): string {
  if (target.startsWith("/")) return target.slice(1);
  const out: string[] = [];
  for (const p of `${baseDir}/${target}`.split("/")) {
    if (p === "..") out.pop();
    else if (p && p !== ".") out.push(p);
  }
  return out.join("/");
}

const dirOf = (path: string) => path.slice(0, path.lastIndexOf("/"));
const relsPathOf = (path: string) => `${dirOf(path)}/_rels/${path.slice(path.lastIndexOf("/") + 1)}.rels`;

async function readText(zip: JSZip, path: string): Promise<string> {
  return (await zip.file(path)?.async("string")) ?? "";
}

/** Relasi dari file `path`: Id → { type, path absolut di dalam zip }. */
async function readRels(zip: JSZip, path: string): Promise<Map<string, { type: string; path: string }>> {
  const xml = await readText(zip, relsPathOf(path));
  return new Map(
    tags(xml, "Relationship").map((t) => [
      attr(t, "Id") ?? "",
      { type: attr(t, "Type") ?? "", path: resolvePath(dirOf(path), unescapeXml(attr(t, "Target") ?? "")) },
    ]),
  );
}

async function listSheets(zip: JSZip): Promise<{ name: string; path: string }[]> {
  const workbookXml = await readText(zip, "xl/workbook.xml");
  if (!workbookXml) throw new ImportFileError(UNREADABLE);
  const rels = await readRels(zip, "xl/workbook.xml");
  return tags(workbookXml, "sheet")
    .map((t) => ({ name: unescapeXml(attr(t, "name") ?? ""), path: rels.get(attr(t, "id") ?? "")?.path ?? "" }))
    .filter((s) => s.path && zip.file(s.path));
}

function decodeCellRef(ref: string): { row: number; col: number } | null {
  const m = ref.match(/^\$?([A-Z]+)\$?(\d+)$/);
  if (!m) return null;
  let col = 0;
  for (const ch of m[1]) col = col * 26 + (ch.charCodeAt(0) - 64);
  return { row: Number(m[2]), col };
}

interface PlacedImage {
  row: number;
  col: number;
  key: string;
  media: Uint8Array;
  /** true = gambar berada di dalam sel (bukan mengambang). */
  inCell: boolean;
}

const mediaKey = (path: string) => path.replace(/[^a-z0-9]+/gi, "-");

async function readImages(zip: JSZip, sheetPath: string): Promise<PlacedImage[]> {
  const sheetXml = await readText(zip, sheetPath);
  const cells = [...sheetXml.matchAll(new RegExp(`<${NS}c\\b([^>]*?)(?:/>|>([\\s\\S]*?)</${NS}c>)`, "g"))].map((m) => ({
    open: m[1],
    body: m[2] ?? "",
  }));
  const out: PlacedImage[] = [];
  const load = async (path: string, row: number, col: number, inCell: boolean) => {
    const media = await zip.file(path)?.async("uint8array");
    if (media) out.push({ row, col, key: mediaKey(path), media, inCell });
  };

  // 1) Gambar mengambang (drawing).
  for (const rel of (await readRels(zip, sheetPath)).values()) {
    if (!rel.type.endsWith("/drawing")) continue;
    const drawingXml = await readText(zip, rel.path);
    const drawingRels = await readRels(zip, rel.path);
    const anchors = [...blocks(drawingXml, "twoCellAnchor"), ...blocks(drawingXml, "oneCellAnchor")];
    for (const a of anchors) {
      const from = blocks(a.body, "from")[0]?.body ?? "";
      const col = Number(blocks(from, "col")[0]?.body);
      const row = Number(blocks(from, "row")[0]?.body);
      if (!Number.isFinite(col) || !Number.isFinite(row)) continue;
      // Baris tempat gambar ini sudah dihapus: Excel menyisakannya setinggi nol di baris berikutnya.
      const to = blocks(a.body, "to")[0]?.body;
      const num = (xml: string, name: string) => Number(blocks(xml, name)[0]?.body ?? 0);
      if (to && (num(to, "row") - row || num(to, "rowOff") - num(from, "rowOff")) <= 0) continue;
      for (const blip of tags(a.body, "blip")) {
        const target = drawingRels.get(attr(blip, "embed") ?? "");
        if (target) await load(target.path, row + 1, col + 1, false);
      }
    }
  }

  // 2) Excel 365 "Place in Cell": sel (vm) → metadata.xml → richData → media.
  const richValues = await readText(zip, "xl/richData/rdrichvalue.xml");
  if (richValues) {
    const metadata = await readText(zip, "xl/metadata.xml");
    const valueMeta = blocks(metadata, "valueMetadata")[0]?.body ?? "";
    const rcIndex = blocks(valueMeta, "bk").map((b) => Number(attr(tags(b.body, "rc")[0] ?? "", "v")));
    const future = blocks(metadata, "futureMetadata").find((b) => attr(b.open, "name") === "XLRICHVALUE")?.body ?? "";
    const rvIndex = blocks(future, "bk").map((b) => Number(attr(tags(b.body, "rvb")[0] ?? "", "i")));
    const structures = blocks(await readText(zip, "xl/richData/rdrichvaluestructure.xml"), "s").map((s) =>
      tags(s.body, "k").map((k) => attr(k, "n")),
    );
    const imageRef = blocks(richValues, "rv").map((rv) => {
      const pos = (structures[Number(attr(rv.open, "s"))] ?? []).indexOf("_rvRel:LocalImageIdentifier");
      return pos >= 0 ? Number(blocks(rv.body, "v")[pos]?.body) : NaN;
    });
    const relIds = tags(await readText(zip, "xl/richData/richValueRel.xml"), "rel").map((t) => attr(t, "id") ?? "");
    const relMap = await readRels(zip, "xl/richData/richValueRel.xml");
    for (const c of cells) {
      const vm = Number(attr(c.open, "vm"));
      const pos = decodeCellRef(attr(c.open, "r") ?? "");
      if (!vm || !pos) continue;
      const target = relMap.get(relIds[imageRef[rvIndex[rcIndex[vm - 1]]]]);
      if (target) await load(target.path, pos.row, pos.col, true);
    }
  }

  // 3) WPS Office: =DISPIMG("ID_…", 1) → xl/cellimages.xml.
  const cellImagesXml = await readText(zip, "xl/cellimages.xml");
  if (cellImagesXml) {
    const rels = await readRels(zip, "xl/cellimages.xml");
    const byName = new Map<string, string>();
    for (const pic of blocks(cellImagesXml, "pic")) {
      const name = attr(tags(pic.body, "cNvPr")[0] ?? "", "name");
      const target = rels.get(attr(tags(pic.body, "blip")[0] ?? "", "embed") ?? "");
      if (name && target) byName.set(name, target.path);
    }
    for (const c of cells) {
      const id = unescapeXml(c.body).match(/DISPIMG\(\s*"([^"]+)"/)?.[1];
      const pos = decodeCellRef(attr(c.open, "r") ?? "");
      const path = id && byName.get(id);
      if (path && pos) await load(path, pos.row, pos.col, true);
    }
  }

  return out;
}

function cellText(cell: ExcelJS.Cell): string {
  const v = cell.value;
  if (v == null) return "";
  if (typeof v === "object") {
    if ("richText" in v) return v.richText.map((t) => t.text).join("");
    if ("result" in v) return v.result == null || typeof v.result === "object" ? "" : String(v.result);
    if ("text" in v) return String(v.text);
    // Mis. #VALUE!. Untuk sel berisi gambar (Place in Cell) nilainya diganti gambar di readXlsx.
    if ("error" in v) return String(v.error);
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
