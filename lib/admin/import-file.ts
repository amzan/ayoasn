// Membaca file Excel (.xlsx) atau CSV menjadi baris data. Hanya dipakai di server.
import ExcelJS from "exceljs";
import Papa from "papaparse";
import { MAX_IMPORT_ROWS, type SheetRecord } from "./question-input.ts";

export const MAX_IMPORT_BYTES = 5 * 1024 * 1024;

export class ImportFileError extends Error {}

export function detectFormat(filename: string): "xlsx" | "csv" | null {
  const name = filename.toLowerCase();
  if (name.endsWith(".xlsx")) return "xlsx";
  if (name.endsWith(".csv")) return "csv";
  return null;
}

export async function readSpreadsheet(data: ArrayBuffer, filename: string): Promise<SheetRecord[]> {
  const format = detectFormat(filename);
  if (!format) throw new ImportFileError("Format file harus .xlsx atau .csv.");
  if (data.byteLength === 0) throw new ImportFileError("File kosong.");
  if (data.byteLength > MAX_IMPORT_BYTES) throw new ImportFileError("Ukuran file maksimal 5 MB.");

  const records = format === "xlsx" ? await readXlsx(data) : readCsv(data);
  if (records.length === 0) throw new ImportFileError("Tidak ada baris data di bawah header.");
  if (records.length > MAX_IMPORT_ROWS) {
    throw new ImportFileError(`Maksimal ${MAX_IMPORT_ROWS.toLocaleString("id-ID")} soal per sekali impor.`);
  }
  return records;
}

async function readXlsx(data: ArrayBuffer): Promise<SheetRecord[]> {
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
  const records: SheetRecord[] = [];
  sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    const cells: string[] = [];
    row.eachCell({ includeEmpty: true }, (cell, col) => {
      cells[col - 1] = cellText(cell);
    });
    if (!headers) {
      headers = cells.map((c) => c ?? "");
      return;
    }
    const values: Record<string, string> = {};
    headers.forEach((h, i) => {
      if (h) values[h] = cells[i] ?? "";
    });
    records.push({ row: rowNumber, values });
  });
  if (!headers) throw new ImportFileError("Sheet kosong.");
  return records;
}

function cellText(cell: ExcelJS.Cell): string {
  const v = cell.value;
  if (v == null) return "";
  if (typeof v === "object") {
    if ("richText" in v) return v.richText.map((t) => t.text).join("");
    if ("result" in v) return v.result == null ? "" : String(v.result);
    if ("text" in v) return String(v.text);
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
