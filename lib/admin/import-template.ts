// Template import soal (Excel & CSV) beserta contoh orisinal untuk tiap subtes.
import ExcelJS from "exceljs";
import Papa from "papaparse";
import { BANK_COLUMNS, QUESTION_DIFFICULTIES } from "./question-input.ts";

type TemplateRow = Partial<Record<(typeof BANK_COLUMNS)[number], string | number>>;

export const TEMPLATE_EXAMPLES: TemplateRow[] = [
  {
    subtes: "TWK",
    topik: "Pilar Negara",
    soal: "Nilai Pancasila yang paling tepat diterapkan ketika warga desa memutuskan lokasi pembangunan balai warga adalah nilai sila ke-…",
    opsi_a: "pertama",
    opsi_b: "kedua",
    opsi_c: "ketiga",
    opsi_d: "keempat",
    opsi_e: "kelima",
    kunci: "D",
    pembahasan:
      "Sila keempat menekankan pengambilan keputusan bersama melalui musyawarah untuk mufakat, sesuai dengan cara warga memutuskan lokasi balai.",
  },
  {
    subtes: "TIU",
    topik: "Numerik - Deret Angka",
    soal: "Bilangan berikutnya dari deret 2, 5, 11, 23, 47, … adalah",
    opsi_a: 94,
    opsi_b: 95,
    opsi_c: 96,
    opsi_d: 97,
    opsi_e: 98,
    kunci: "B",
    pembahasan: "Setiap suku = suku sebelumnya × 2 + 1. Jadi 47 × 2 + 1 = 95.",
  },
  {
    subtes: "TKP",
    topik: "Pelayanan Publik",
    soal: "Seorang warga datang ke loket Anda lima menit sebelum layanan tutup dengan berkas yang belum lengkap. Sikap Anda adalah …",
    opsi_a: "Menolak karena jam layanan hampir berakhir",
    opsi_b: "Meminta warga datang lagi besok tanpa penjelasan",
    opsi_c: "Menerima berkas apa adanya agar warga tidak kecewa",
    opsi_d: "Menjelaskan kekurangan berkas dan memberikan daftar persyaratan",
    opsi_e: "Memeriksa berkas, menjelaskan kekurangannya dengan rinci, dan memastikan warga tahu cara melengkapinya agar segera diproses",
    bobot_a: 1,
    bobot_b: 2,
    bobot_c: 3,
    bobot_d: 4,
    bobot_e: 5,
    pembahasan:
      "Pelayanan terbaik tetap mengikuti aturan (berkas harus lengkap) sambil membantu warga secara aktif sampai urusannya bisa diproses.",
  },
];

/** Penjelasan kolom soal; dipakai juga oleh file unduhan bank soal. */
export const COLUMN_GUIDE: [string, string][] = [
  ["subtes", "Wajib. TWK, TIU, atau TKP."],
  ["topik", "Opsional. Nama sub-materi; dibuat otomatis bila belum ada."],
  ["soal", "Wajib. Teks soal. Rumus boleh ditulis di antara tanda $ … $."],
  ["gambar", "Opsional. Gambar soal: tempel gambar PNG/JPG langsung di sel ini (Excel), atau tulis URL gambar (https://…)."],
  ["opsi_a … opsi_e", "Minimal opsi A dan B. Opsi harus berurutan (A, B, C, …) tanpa lompatan."],
  ["gambar_a … gambar_e", "Opsional. Gambar untuk opsi A–E: tempel gambar PNG/JPG di sel atau tulis URL. Opsi boleh berupa gambar saja (teks opsi dikosongkan)."],
  ["kunci", "Wajib untuk TWK/TIU: huruf opsi yang benar (A–E). Kosongkan untuk TKP."],
  ["bobot_a … bobot_e", "Wajib untuk TKP: nilai 1–5 untuk tiap opsi, minimal satu opsi bernilai 5. Kosongkan untuk TWK/TIU."],
  ["pembahasan", "Opsional, tetapi sangat disarankan. Ditampilkan setelah ujian selesai."],
];

export const IMAGE_GUIDE: [string, string][] = [
  ["Gambar", "Gambar bisa ditempel (Ctrl+V), lewat Insert → Pictures → Place in Cell, atau Place over Cells. Letakkan pojok kiri atas gambar di dalam sel tujuan pada baris soal yang sama."],
  ["", "Satu gambar per sel, format PNG atau JPG (GIF/WEBP juga diterima), maks. 2 MB per gambar. Gambar di kolom soal dianggap gambar soal; gambar di kolom opsi_a dianggap gambar opsi A, dst."],
  ["", "Gambar hanya terbaca dari file .xlsx. Untuk CSV, isi kolom gambar dengan URL."],
];

export const PACKAGE_GUIDE =
  'Nama paket tempat soal ini dipasang. Lebih dari satu paket: pisahkan dengan tanda | (contoh: "Paket A | Paket B"). Kosong = hanya di bank soal. Nama harus sama dengan sheet Daftar Paket.';

const GUIDE: [string, string][] = [
  ["paket", `${PACKAGE_GUIDE} Bila kosong dan Anda memilih paket di halaman import, soal dipasang ke paket pilihan itu.`],
  ...COLUMN_GUIDE,
  ["kesulitan", "Opsional. sedang, sulit, atau sangat_sulit. Kosong = sedang."],
  ["status", "Opsional. aktif atau nonaktif. Kosong = aktif."],
  ["id_soal", "Biarkan kosong. Hanya dipakai di file unduhan bank soal, untuk merevisi soal yang sudah ada."],
  ["", ""],
  ["Catatan", "Jika ada satu baris yang salah, tidak ada soal yang disimpan. Perbaiki baris yang ditandai lalu unggah lagi."],
  ["", "Maksimal 1.000 soal per file; .xlsx maks. 20 MB (termasuk gambar), .csv maks. 5 MB. Hapus tiga baris contoh sebelum mengunggah soal Anda."],
  ...IMAGE_GUIDE,
];

export function columnWidth(key: string): number {
  if (key === "soal" || key === "pembahasan") return 60;
  if (key.startsWith("opsi")) return 28;
  if (key === "topik") return 24;
  if (key === "paket") return 34;
  if (key === "id_soal") return 38;
  if (key === "kesulitan") return 14;
  return key.startsWith("gambar") ? 16 : 10;
}

/** @param packages isi sheet Daftar Paket: nama yang dikenali di kolom paket. */
export async function buildXlsxTemplate(packages: { label: string; slug: string }[] = []): Promise<Uint8Array<ArrayBuffer>> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "AyoASN";

  const sheet = wb.addWorksheet("Soal", { views: [{ state: "frozen", xSplit: 1, ySplit: 1 }] });
  // Format teks (@) mencegah Excel mengubah isian seperti "1/2" menjadi tanggal.
  sheet.columns = BANK_COLUMNS.map((key) => ({ header: key, key, width: columnWidth(key), style: { numFmt: "@" } }));
  sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  sheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E06AA" } };
  for (const ex of TEMPLATE_EXAMPLES) sheet.addRow({ ...ex, kesulitan: "sedang", status: "aktif" });
  sheet.eachRow((row, n) => {
    if (n > 1) row.alignment = { vertical: "top", wrapText: true };
  });
  addDropdowns(sheet, 1001);

  const list = wb.addWorksheet("Daftar Paket");
  list.columns = [
    { header: "Nama untuk kolom paket", key: "label", width: 50 },
    { header: "Slug", key: "slug", width: 40 },
  ];
  list.getRow(1).font = { bold: true };
  list.addRows(packages);

  const guide = wb.addWorksheet("Petunjuk");
  guide.columns = [
    { header: "Kolom", key: "k", width: 22 },
    { header: "Keterangan", key: "v", width: 100 },
  ];
  guide.getRow(1).font = { bold: true };
  for (const [k, v] of GUIDE) guide.addRow({ k, v });

  // writeBuffer() berupa Node Buffer; salin ke Uint8Array biasa untuk body Response.
  return Uint8Array.from(new Uint8Array(await wb.xlsx.writeBuffer()));
}

/** Dropdown subtes, kesulitan, dan status sampai baris lastRow. */
export function addDropdowns(sheet: ExcelJS.Worksheet, lastRow: number) {
  const lists: [(typeof BANK_COLUMNS)[number], string][] = [
    ["subtes", "TWK,TIU,TKP"],
    ["kesulitan", QUESTION_DIFFICULTIES.join(",")],
    ["status", "aktif,nonaktif"],
  ];
  for (const [key, values] of lists) {
    const col = sheet.getColumn(key).letter;
    // Satu aturan untuk seluruh rentang; tipe ExcelJS tidak memuat `dataValidations`.
    (sheet as unknown as { dataValidations: { add(range: string, v: ExcelJS.DataValidation): void } }).dataValidations.add(
      `${col}2:${col}${lastRow}`,
      { type: "list", allowBlank: true, formulae: [`"${values}"`] },
    );
  }
}

export function buildCsvTemplate(): string {
  const csv = Papa.unparse({
    fields: [...BANK_COLUMNS],
    data: TEMPLATE_EXAMPLES.map((ex) => ({ ...ex, kesulitan: "sedang", status: "aktif" }) as TemplateRow).map((ex) => BANK_COLUMNS.map((c) => ex[c] ?? "")),
  });
  // BOM agar Excel membaca UTF-8 dengan benar.
  return `\uFEFF${csv}\r\n`;
}
