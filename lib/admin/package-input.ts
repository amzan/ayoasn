import { z } from "zod";
import { SUBTESTS } from "./question-input.ts";
import { SLUG_PATTERN } from "./slug.ts";

export const DIFFICULTIES = ["sedang", "sulit", "sangat_sulit"] as const;
export const DIFFICULTY_LABEL: Record<(typeof DIFFICULTIES)[number], string> = {
  sedang: "Sedang",
  sulit: "Sulit",
  sangat_sulit: "Sangat Sulit",
};

const sectionSchema = z.object({
  subtest: z.enum(SUBTESTS),
  question_count: z.number().int().min(1, "Jumlah soal minimal 1.").max(500),
  passing_grade: z.number().int().min(0, "Ambang batas tidak boleh negatif."),
  correct_points: z.number().int().min(1).max(100).default(5),
});

/** Skor maksimal subtes: TKP = jumlah soal × 5, TWK/TIU = jumlah soal × poin benar. */
export function sectionMaxScore(s: { subtest: string; question_count: number; correct_points: number }): number {
  return s.question_count * (s.subtest === "TKP" ? 5 : s.correct_points);
}

export const packageSchema = z
  .object({
    category_id: z.uuid("Pilih kategori."),
    title: z.string().trim().min(3, "Judul minimal 3 karakter.").max(150, "Judul terlalu panjang."),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .max(80, "Slug maksimal 80 karakter.")
      .regex(SLUG_PATTERN, "Slug hanya boleh huruf kecil, angka, dan tanda hubung."),
    description: z
      .string()
      .trim()
      .max(2000)
      .optional()
      .transform((v) => v || null),
    difficulty: z.enum(DIFFICULTIES),
    duration_minutes: z.number().int().min(1, "Durasi minimal 1 menit.").max(600, "Durasi maksimal 600 menit."),
    is_premium: z.boolean(),
    price: z.number().int().min(0).nullable(),
    shuffle_questions: z.boolean(),
    shuffle_options: z.boolean(),
    passing_total: z.number().int().min(0).nullable(),
    is_published: z.boolean(),
    /** Latihan Materi: tanpa timer & lock-down, tidak tampil di katalog tryout. */
    is_practice: z.boolean().default(false),
    sections: z.array(sectionSchema).min(1, "Aktifkan minimal satu subtes.").max(3),
  })
  .superRefine((p, ctx) => {
    if (new Set(p.sections.map((s) => s.subtest)).size !== p.sections.length) {
      ctx.addIssue({ code: "custom", path: ["sections"], message: "Subtes tidak boleh ganda." });
    }
    for (const s of p.sections) {
      const max = sectionMaxScore(s);
      if (s.passing_grade > max) {
        ctx.addIssue({
          code: "custom",
          path: ["sections"],
          message: `Ambang batas ${s.subtest} (${s.passing_grade}) melebihi skor maksimal ${max}.`,
        });
      }
    }
    const total = p.sections.reduce((n, s) => n + sectionMaxScore(s), 0);
    if (p.passing_total != null && p.passing_total > total) {
      ctx.addIssue({ code: "custom", path: ["passing_total"], message: `Ambang total melebihi skor maksimal ${total}.` });
    }
  });

export type PackageInput = z.output<typeof packageSchema>;
