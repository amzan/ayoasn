// Evaluasi belajar dari satu sesi tryout: penguasaan per topik, prioritas belajar, dan kebiasaan mengerjakan.
// Murni (tanpa I/O) agar bisa diuji: npm run test:exam
import type { AttemptResult, ReviewQuestion, SectionResult, Subtest } from "./types";

/** "belum": semua soal topik ini dikosongkan, jadi kemampuannya belum terukur. */
export type Level = "lemah" | "sedang" | "kuat" | "belum";

export interface TopicStat {
  key: string;
  subtest: Subtest;
  topic: string;
  total: number;
  correct: number; // TWK/TIU: benar; TKP: jawaban berbobot 5
  wrong: number; // TWK/TIU: salah; TKP: jawaban berbobot ≤ 3
  blank: number;
  doubtful: number;
  doubtfulRight: number; // ditandai ragu tetapi benar (atau bobot 5 untuk TKP)
  points: number;
  maxPoints: number;
  mastery: number; // 0–1
  level: Level;
  missedNos: number[]; // nomor soal salah/kosong (TKP: bobot < 5), untuk tautan ke pembahasan
}

export interface SectionGap {
  subtest: Subtest;
  score: number;
  max: number;
  passing: number;
  passed: boolean;
  /** TWK/TIU: tambahan jawaban benar yang dibutuhkan; TKP: tambahan poin. 0 bila sudah lulus. */
  need: number;
  unit: "benar" | "poin";
  delta: number | null; // dibanding sesi sebelumnya pada paket yang sama
}

export interface Insight {
  tone: "good" | "warn" | "info";
  title: string;
  text: string;
}

export interface Evaluation {
  topics: TopicStat[];
  priorities: TopicStat[];
  sections: SectionGap[];
  insights: Insight[];
  totalDelta: number | null;
  counts: Record<Level, number>;
  /** Lebih dari separuh soal kosong: evaluasi belum mencerminkan kemampuan. */
  lowEffort: boolean;
  answered: number;
  total: number;
}

export interface PreviousAttempt {
  score_total: number;
  sections: Pick<SectionResult, "subtest" | "score">[] | null;
}

/** Batas penguasaan. TKP memakai rata-rata bobot (4,2 ≈ 0,84; 3,5 = 0,7). */
const THRESHOLDS: Record<Subtest, { strong: number; weak: number }> = {
  TWK: { strong: 0.8, weak: 0.6 },
  TIU: { strong: 0.8, weak: 0.6 },
  TKP: { strong: 0.84, weak: 0.7 },
};

export function levelOf(subtest: Subtest, mastery: number): Level {
  const t = THRESHOLDS[subtest];
  return mastery >= t.strong ? "kuat" : mastery < t.weak ? "lemah" : "sedang";
}

export function evaluate(
  result: Pick<AttemptResult, "sections" | "score_total" | "duration_seconds" | "status" | "blank_count">,
  questions: ReviewQuestion[],
  opts: { durationMinutes?: number | null; previous?: PreviousAttempt | null } = {},
): Evaluation {
  const pointsPer = new Map(result.sections.map((s) => [s.subtest, s.total ? s.max_score / s.total : 5]));
  const map = new Map<string, TopicStat>();

  for (const q of questions) {
    const topic = q.topic ?? "Lainnya";
    const key = `${q.subtest}:${topic}`;
    let t = map.get(key);
    if (!t) {
      t = {
        key, subtest: q.subtest, topic, total: 0, correct: 0, wrong: 0, blank: 0, doubtful: 0, doubtfulRight: 0,
        points: 0, maxPoints: 0, mastery: 0, level: "lemah", missedNos: [],
      };
      map.set(key, t);
    }
    const tkp = q.subtest === "TKP";
    const right = tkp ? q.points >= 5 : q.is_correct === true;
    t.total++;
    t.points += q.points;
    t.maxPoints += tkp ? 5 : (pointsPer.get(q.subtest) ?? 5);
    if (!q.answer) t.blank++;
    else if (right) t.correct++;
    else if (!tkp || q.points <= 3) t.wrong++;
    if (q.doubtful) {
      t.doubtful++;
      if (right) t.doubtfulRight++;
    }
    if (!right) t.missedNos.push(q.no);
  }

  const order: Subtest[] = ["TWK", "TIU", "TKP"];
  const topics = [...map.values()]
    .map((t) => {
      const mastery = t.maxPoints ? t.points / t.maxPoints : 0;
      return { ...t, mastery, level: t.blank === t.total ? ("belum" as const) : levelOf(t.subtest, mastery) };
    })
    .sort((a, b) => order.indexOf(a.subtest) - order.indexOf(b.subtest) || a.mastery - b.mastery);

  const prev = new Map((opts.previous?.sections ?? []).map((s) => [s.subtest, s.score]));
  const sections: SectionGap[] = result.sections.map((s) => {
    const tkp = s.subtest === "TKP";
    const per = pointsPer.get(s.subtest) ?? 5;
    const short = Math.max(0, s.passing_grade - s.score);
    return {
      subtest: s.subtest,
      score: s.score,
      max: s.max_score,
      passing: s.passing_grade,
      passed: s.passed,
      need: tkp ? short : Math.ceil(short / per),
      unit: tkp ? "poin" : "benar",
      delta: prev.has(s.subtest) ? s.score - prev.get(s.subtest)! : null,
    };
  });

  // Prioritas: topik belum kuat dengan poin hilang terbanyak; subtes yang belum lulus didahulukan.
  const failing = new Set(sections.filter((s) => !s.passed).map((s) => s.subtest));
  const priorities = topics
    .filter((t) => t.level === "lemah" || t.level === "sedang")
    .map((t) => ({ t, w: (t.maxPoints - t.points) * (failing.has(t.subtest) ? 1.5 : 1) }))
    .sort((a, b) => b.w - a.w)
    .slice(0, 3)
    .map((x) => x.t);

  const counts = { lemah: 0, sedang: 0, kuat: 0, belum: 0 };
  for (const t of topics) counts[t.level]++;

  const answered = questions.filter((q) => q.answer).length;
  const lowEffort = questions.length > 0 && answered * 2 < questions.length;

  return {
    topics,
    priorities,
    sections,
    insights: insights(result, questions, opts.durationMinutes ?? null, lowEffort),
    totalDelta: opts.previous ? result.score_total - opts.previous.score_total : null,
    counts,
    lowEffort,
    answered,
    total: questions.length,
  };
}

function insights(
  result: Pick<AttemptResult, "duration_seconds" | "status" | "blank_count">,
  questions: ReviewQuestion[],
  durationMinutes: number | null,
  lowEffort: boolean,
): Insight[] {
  const out: Insight[] = [];

  const blank = questions.filter((q) => !q.answer).length;
  if (lowEffort) {
    out.push({
      tone: "warn",
      title: `Sebagian besar soal belum dijawab (${blank} dari ${questions.length} kosong)`,
      text: "Evaluasi ini belum mencerminkan kemampuanmu. Kerjakan ulang tryout sampai selesai agar kelemahan dan kekuatanmu bisa diukur dengan tepat.",
    });
  } else if (blank > 0) {
    out.push({
      tone: "warn",
      title: `${blank} soal dibiarkan kosong`,
      text: "Jawaban salah tidak mengurangi nilai SKD, jadi soal kosong adalah poin yang terbuang. Sisakan 2–3 menit di akhir untuk mengisi semua soal, walau dengan tebakan terbaik.",
    });
  } else {
    out.push({ tone: "good", title: "Semua soal terjawab", text: "Bagus — tidak ada poin yang terbuang karena soal kosong." });
  }

  const doubt = questions.filter((q) => q.doubtful && q.answer && q.subtest !== "TKP");
  if (doubt.length >= 3) {
    const right = doubt.filter((q) => q.is_correct).length;
    const pct = Math.round((right / doubt.length) * 100);
    out.push(
      pct >= 50
        ? {
            tone: "info",
            title: `Insting ragu-ragumu cukup tajam (${pct}% benar)`,
            text: `Dari ${doubt.length} soal TWK/TIU yang kamu tandai ragu, ${right} ternyata benar. Pelajari ulang topiknya agar ragu berubah jadi yakin dan kamu tidak membuang waktu untuk menimbang.`,
          }
        : {
            tone: "warn",
            title: `Jawaban ragu-ragu sering meleset (${pct}% benar)`,
            text: `Hanya ${right} dari ${doubt.length} soal ragu yang benar. Ini tanda konsep dasarnya belum kokoh — baca pembahasan soal-soal itu dan catat pola jebakannya.`,
          },
    );
  }

  // Waktu tidak bermakna bila tryout ditinggalkan dengan sebagian besar soal kosong.
  if (durationMinutes && result.duration_seconds > 0 && !lowEffort) {
    const used = result.duration_seconds / (durationMinutes * 60);
    const min = Math.round(result.duration_seconds / 60);
    if (result.status === "expired" || used >= 0.97) {
      out.push({
        tone: "warn",
        title: "Waktu habis atau nyaris habis",
        text: `Target kecepatan ±${Math.round((durationMinutes * 60) / Math.max(1, questions.length))} detik per soal. Kerjakan TKP dan TWK lebih dulu (lebih cepat), lalu TIU; lewati soal hitungan panjang dan kembali di putaran kedua.`,
      });
    } else if (used < 0.5) {
      out.push({
        tone: "info",
        title: `Selesai cepat (${min} dari ${durationMinutes} menit)`,
        text: "Masih ada banyak waktu tersisa. Gunakan untuk memeriksa ulang soal yang ditandai ragu dan soal hitungan — sering ada salah hitung kecil.",
      });
    } else {
      out.push({
        tone: "good",
        title: `Manajemen waktu baik (${min} dari ${durationMinutes} menit)`,
        text: "Kecepatanmu sudah pas. Pertahankan ritme ini dan sisakan waktu untuk mengecek soal yang ditandai ragu.",
      });
    }
  }

  const tkp = questions.filter((q) => q.subtest === "TKP" && q.answer);
  if (tkp.length >= 5) {
    const avg = tkp.reduce((n, q) => n + q.points, 0) / tkp.length;
    out.push(
      avg >= 4.2
        ? { tone: "good", title: `Pola jawaban TKP kuat (rata-rata ${avg.toFixed(1)})`, text: "Kamu konsisten memilih sikap yang paling profesional dan solutif." }
        : {
            tone: "info",
            title: `Rata-rata poin TKP ${avg.toFixed(1)} dari 5`,
            text: "Di TKP, pilih respons yang proaktif, menyelesaikan masalah sendiri dulu, mengutamakan kepentingan organisasi/publik, dan tetap sesuai aturan. Hindari opsi yang pasif, menyalahkan, atau menunda.",
          },
    );
  }
  return out;
}

export const LEVEL_LABEL: Record<Level, string> = {
  lemah: "Perlu dipelajari ulang",
  sedang: "Hampir dikuasai",
  kuat: "Sudah dikuasai",
  belum: "Belum dikerjakan",
};
