// Validasi soal (dipakai form admin & import Excel/CSV). Database memvalidasi ulang
// di _admin_write_question, jadi aturan di sini harus sama dengan aturan di SQL.
//
// Catatan: file ini sengaja hanya bergantung pada `zod` dan tanpa alias `@/`
// agar bisa diuji langsung dengan Node (scripts/test-import.mts).
import { z } from "zod";

export const SUBTESTS = ["TWK", "TIU", "TKP"] as const;
export const QUESTION_DIFFICULTIES = ["sedang", "sulit", "sangat_sulit"] as const;
export const QUESTION_DIFFICULTY_LABEL: Record<(typeof QUESTION_DIFFICULTIES)[number], string> = {
  sedang: "Sedang",
  sulit: "Sulit",
  sangat_sulit: "Sangat Sulit",
};
export const OPTION_LABELS = ["A", "B", "C", "D", "E"] as const;
export type SubtestCode = (typeof SUBTESTS)[number];
export type QuestionDifficulty = (typeof QUESTION_DIFFICULTIES)[number];
export type OptionLabel = (typeof OPTION_LABELS)[number];

const optionalUrl = z
  .string()
  .trim()
  .max(2000)
  .refine((v) => v === "" || /^https?:\/\//i.test(v), "URL gambar harus diawali http:// atau https://.")
  .optional()
  .transform((v) => (v ? v : null));

const optionSchema = z.object({
  label: z.enum(OPTION_LABELS),
  body: z.string().max(5000, "Teks opsi terlalu panjang.").default(""),
  image_url: optionalUrl,
  is_correct: z.boolean().optional(),
  weight: z.number().int().min(1).max(5).nullable().optional(),
});

export const questionSchema = z
  .object({
    subtest: z.enum(SUBTESTS, "Subtes harus TWK, TIU, atau TKP."),
    topic_id: z.uuid().nullable().optional(),
    difficulty: z.enum(QUESTION_DIFFICULTIES).default("sedang"),
    body: z.string().trim().min(1, "Teks soal wajib diisi.").max(20000, "Teks soal terlalu panjang."),
    image_url: optionalUrl,
    explanation: z
      .string()
      .trim()
      .max(20000, "Pembahasan terlalu panjang.")
      .optional()
      .transform((v) => (v ? v : null)),
    is_active: z.boolean().default(true),
    options: z.array(optionSchema).min(2, "Minimal 2 opsi jawaban.").max(5, "Maksimal 5 opsi jawaban."),
  })
  .superRefine((q, ctx) => {
    const labels = q.options.map((o) => o.label).join("");
    if (labels !== OPTION_LABELS.slice(0, q.options.length).join("")) {
      ctx.addIssue({ code: "custom", path: ["options"], message: "Opsi harus berurutan mulai dari A tanpa lompatan." });
    }
    for (const o of q.options) {
      if (!o.body.trim() && !o.image_url) {
        ctx.addIssue({ code: "custom", path: ["options"], message: `Opsi ${o.label} kosong (isi teks atau gambar).` });
      }
    }
    if (q.subtest === "TKP") {
      const missing = q.options.filter((o) => !o.weight).map((o) => o.label);
      if (missing.length) {
        ctx.addIssue({ code: "custom", path: ["options"], message: `Bobot opsi ${missing.join(", ")} harus 1–5.` });
      } else if (!q.options.some((o) => o.weight === 5)) {
        ctx.addIssue({ code: "custom", path: ["options"], message: "Soal TKP harus punya satu opsi berbobot 5." });
      }
    } else {
      const correct = q.options.filter((o) => o.is_correct).length;
      if (correct !== 1) {
        ctx.addIssue({ code: "custom", path: ["options"], message: "Soal TWK/TIU harus punya tepat satu kunci jawaban." });
      }
    }
  })
  // Normalisasi sesuai subtes: TKP memakai bobot, TWK/TIU memakai kunci.
  .transform((q) => ({
    ...q,
    options: q.options.map((o) => ({
      label: o.label,
      body: o.body,
      image_url: o.image_url,
      is_correct: q.subtest === "TKP" ? false : Boolean(o.is_correct),
      weight: q.subtest === "TKP" ? (o.weight ?? null) : null,
    })),
  }));

export type QuestionInput = z.output<typeof questionSchema>;

export function issueMessages(error: z.ZodError): string[] {
  return [...new Set(error.issues.map((i) => i.message))];
}

// ---------------------------------------------------------------------------
// Import: baris tabel (header sudah dinormalisasi) → soal tervalidasi
// ---------------------------------------------------------------------------

/** Kolom template beserta alias yang juga diterima. */
export const COLUMN_ALIASES: Record<string, string[]> = {
  subtes: ["subtes", "subtest", "jenis"],
  topik: ["topik", "sub_materi", "submateri", "materi"],
  soal: ["soal", "pertanyaan", "teks_soal"],
  gambar: ["gambar", "gambar_soal", "image_url"],
  kunci: ["kunci", "kunci_jawaban", "jawaban"],
  pembahasan: ["pembahasan", "penjelasan"],
  ...Object.fromEntries(
    OPTION_LABELS.flatMap((l) => {
      const x = l.toLowerCase();
      return [
        [`opsi_${x}`, [`opsi_${x}`, `pilihan_${x}`]],
        [`gambar_${x}`, [`gambar_${x}`, `gambar_opsi_${x}`]],
        [`bobot_${x}`, [`bobot_${x}`, `nilai_${x}`, `skor_${x}`]],
      ];
    }),
  ),
};

export const TEMPLATE_COLUMNS = [
  "subtes",
  "topik",
  "soal",
  "gambar",
  ...OPTION_LABELS.map((l) => `opsi_${l.toLowerCase()}`),
  ...OPTION_LABELS.map((l) => `gambar_${l.toLowerCase()}`),
  "kunci",
  ...OPTION_LABELS.map((l) => `bobot_${l.toLowerCase()}`),
  "pembahasan",
] as const;

/** Kolom file Excel: sama untuk template import dan unduhan bank soal. */
export const BANK_COLUMNS = ["paket", ...TEMPLATE_COLUMNS, "kesulitan", "status", "id_soal"] as const;

export const MAX_IMPORT_ROWS = 1000;

export function normalizeHeader(h: string): string {
  return h
    .replace(/^﻿/, "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

export interface ImportRow extends QuestionInput {
  row: number;
  topic: string | null;
}

export interface ImportRowError {
  row: number;
  messages: string[];
}

export interface ParsedImport {
  rows: ImportRow[];
  errors: ImportRowError[];
  /** Kolom wajib yang tidak ditemukan di header. */
  missingColumns: string[];
}

export interface SheetRecord {
  /** Nomor baris seperti terlihat di Excel (header = baris 1). */
  row: number;
  /** Nilai sel dengan kunci header asli (belum dinormalisasi). */
  values: Record<string, unknown>;
}

export function parseImportRecords(records: SheetRecord[]): ParsedImport {
  const headerKeys = new Set(records.flatMap((r) => Object.keys(r.values)).map(normalizeHeader));
  const resolve = (canonical: string) => COLUMN_ALIASES[canonical].find((a) => headerKeys.has(a));
  const columnFor: Record<string, string | undefined> = {};
  for (const c of Object.keys(COLUMN_ALIASES)) columnFor[c] = resolve(c);

  const missingColumns = ["subtes", "soal", "opsi_a", "opsi_b"].filter((c) => !columnFor[c]);
  if (missingColumns.length) return { rows: [], errors: [], missingColumns };

  const rows: ImportRow[] = [];
  const errors: ImportRowError[] = [];

  for (const { row: rowNo, values } of records) {
    const rec: Record<string, string> = {};
    for (const [k, v] of Object.entries(values)) rec[normalizeHeader(k)] = v == null ? "" : String(v).trim();
    const get = (canonical: string) => {
      const col = columnFor[canonical];
      return col ? (rec[col] ?? "") : "";
    };

    // Lewati baris yang benar-benar kosong.
    if (Object.values(rec).every((v) => v === "")) continue;

    const messages: string[] = [];
    // Juga muncul bila gambar di dalam sel dibuka lalu disimpan aplikasi yang tidak mengenalnya.
    const broken = Object.keys(rec).filter((k) => /^#(VALUE!|REF!|NAME\?|N\/A|DIV\/0!|NUM!|NULL!)$/.test(rec[k]));
    if (broken.length) messages.push(`Kolom ${broken.join(", ")} berisi error Excel. Ketik ulang isinya atau tempel ulang gambarnya.`);
    const subtest = get("subtes").toUpperCase();

    // Opsi = label yang memiliki teks atau gambar.
    const present = OPTION_LABELS.filter((l) => get(`opsi_${l.toLowerCase()}`) || get(`gambar_${l.toLowerCase()}`));
    const lastIndex = present.length ? OPTION_LABELS.indexOf(present[present.length - 1]) : -1;
    const labels = OPTION_LABELS.slice(0, lastIndex + 1);

    const key = get("kunci").toUpperCase();
    if (subtest === "TWK" || subtest === "TIU") {
      if (!key) messages.push("Kolom kunci wajib diisi untuk soal TWK/TIU.");
      else if (!(labels as readonly string[]).includes(key)) {
        messages.push(`Kunci "${get("kunci")}" tidak cocok dengan opsi yang ada (${labels.join(", ") || "-"}).`);
      }
    }

    const options = labels.map((label) => {
      const x = label.toLowerCase();
      let weight: number | null = null;
      if (subtest === "TKP") {
        const w = get(`bobot_${x}`);
        weight = /^[1-5]$/.test(w) ? Number(w) : null;
        if (!weight) messages.push(`Bobot opsi ${label} harus bilangan 1–5${w ? ` (tertulis "${w}")` : ""}.`);
      }
      return {
        label,
        body: get(`opsi_${x}`),
        image_url: get(`gambar_${x}`),
        is_correct: label === key,
        weight,
      };
    });

    const result = questionSchema.safeParse({
      subtest,
      body: get("soal"),
      image_url: get("gambar"),
      explanation: get("pembahasan"),
      is_active: true,
      options,
    });

    if (!result.success) {
      // Pesan kunci/bobot yang lebih spesifik sudah ditulis di atas; jangan diulang.
      const hasKeyMsg = messages.some((m) => m.startsWith("Kolom kunci") || m.startsWith("Kunci"));
      const hasWeightMsg = messages.some((m) => m.startsWith("Bobot opsi"));
      for (const m of issueMessages(result.error)) {
        if (hasKeyMsg && m.includes("tepat satu kunci")) continue;
        if (hasWeightMsg && m.startsWith("Bobot opsi")) continue;
        if (!messages.includes(m)) messages.push(m);
      }
    }

    if (messages.length || !result.success) {
      errors.push({ row: rowNo, messages });
      continue;
    }
    rows.push({ ...result.data, row: rowNo, topic: get("topik") || null });
  }

  return { rows, errors, missingColumns: [] };
}
