// Pratinjau paket untuk admin: menyusun soal seperti start_attempt (urutan subtes, posisi, jumlah soal
// per subtes, hanya soal aktif), tetapi tanpa pengacakan dan tanpa membuat percobaan ujian.
import type { ExamPayload, PackageRef, Subtest } from "./types.ts";

export interface PreviewPackage extends PackageRef {
  duration_minutes: number;
  sections: { subtest: Subtest; sort_order: number; question_count: number }[];
}

export interface PreviewRow {
  position: number;
  question: {
    id: string;
    subtest: Subtest;
    body: string;
    image_url: string | null;
    is_active: boolean;
    created_at: string;
    options: { id: string; label: string; body: string; image_url: string | null }[];
  };
}

export function buildPreview(pkg: PreviewPackage, rows: PreviewRow[]): { payload: ExamPayload; notes: string[] } {
  const questions: ExamPayload["questions"] = [];
  const sections: ExamPayload["sections"] = [];
  const notes: string[] = [];
  const sorted = rows
    .filter((r) => r.question.is_active)
    .sort(
      (a, b) =>
        a.position - b.position ||
        a.question.created_at.localeCompare(b.question.created_at) ||
        a.question.id.localeCompare(b.question.id),
    );

  for (const s of [...pkg.sections].sort((a, b) => a.sort_order - b.sort_order)) {
    const pool = sorted.filter((r) => r.question.subtest === s.subtest);
    const shown = pool.slice(0, s.question_count);
    if (pool.length < s.question_count) notes.push(`${s.subtest} kurang ${s.question_count - pool.length} soal.`);
    if (pool.length > s.question_count) notes.push(`${pool.length - s.question_count} soal cadangan ${s.subtest} tidak ditampilkan.`);
    if (shown.length) sections.push({ subtest: s.subtest, count: shown.length, start: questions.length + 1 });
    for (const { question: q } of shown) {
      questions.push({
        no: questions.length + 1,
        id: q.id,
        subtest: q.subtest,
        body: q.body,
        image_url: q.image_url,
        options: [...q.options]
          .sort((a, b) => a.label.localeCompare(b.label))
          .map(({ id, label, body, image_url }) => ({ id, label, body, image_url })),
        answer: null,
        doubtful: false,
      });
    }
  }

  return {
    payload: {
      attempt: {
        id: pkg.id,
        status: "in_progress",
        duration_minutes: pkg.duration_minutes,
        package: { id: pkg.id, slug: pkg.slug, title: pkg.title },
      },
      sections,
      questions,
    },
    notes,
  };
}
