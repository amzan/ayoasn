"use server";

import { adminDb } from "@/lib/supabase/admin";
import {
  getTimeRushConfig,
  TIME_RUSH_MS,
  type TimeRushAnswerInput,
  type TimeRushEvaluation,
  type TimeRushQuestion,
  type TimeRushSubtest,
} from "@/lib/time-rush";

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Ambil soal acak sesuai kuota Time Rush (16 TIU, 13 TWK, atau 45 TKP) tanpa membocorkan kunci. */
export async function startTimeRush(
  subtest: TimeRushSubtest,
): Promise<{ ok: true; questions: TimeRushQuestion[] } | { ok: false; message: string }> {
  const cfg = getTimeRushConfig(subtest);
  if (!cfg) return { ok: false, message: "Jenis tes tidak valid." };
  if (!process.env.SUPABASE_SECRET_KEY) {
    return { ok: false, message: "Bank soal belum dapat diakses di server." };
  }

  const db = adminDb();
  const { data, error } = await db
    .from("questions")
    .select("id, body, image_url, question_options(id, label, body, image_url)")
    .eq("subtest", cfg.subtest)
    .eq("is_active", true)
    .limit(Math.max(cfg.questionCount * 3, 100));

  if (error) {
    console.error("Gagal memuat soal Time Rush:", error.message);
    return { ok: false, message: "Gagal memuat soal. Coba lagi beberapa saat lagi." };
  }

  const rows = (data ?? []) as unknown as {
    id: string;
    body: string;
    image_url: string | null;
    question_options: { id: string; label: string; body: string; image_url: string | null }[];
  }[];

  const valid = rows.filter((q) => Array.isArray(q.question_options) && q.question_options.length >= 2);
  if (valid.length === 0) {
    return { ok: false, message: `Belum ada soal ${cfg.subtest} yang tersedia di Bank Soal.` };
  }

  const picked = shuffle(valid)
    .slice(0, cfg.questionCount)
    .map((q) => ({
      id: q.id,
      body: q.body,
      image_url: q.image_url,
      options: [...q.question_options].sort((a, b) => a.label.localeCompare(b.label)),
    }));

  return { ok: true, questions: picked };
}

/** Hitung evaluasi Time Rush: rata-rata waktu per soal & persentase ketepatan nilai sempurna. */
export async function evaluateTimeRush(
  subtest: TimeRushSubtest,
  answers: TimeRushAnswerInput[],
): Promise<{ ok: true; result: TimeRushEvaluation } | { ok: false; message: string }> {
  const cfg = getTimeRushConfig(subtest);
  if (!cfg || answers.length === 0) {
    return { ok: false, message: "Data jawaban tidak valid." };
  }

  const optionIds = answers.map((a) => a.optionId).filter((id): id is string => Boolean(id));
  const optionMap = new Map<string, { question_id: string; is_correct: boolean; weight: number | null }>();

  if (optionIds.length > 0) {
    const { data, error } = await adminDb()
      .from("question_options")
      .select("id, question_id, is_correct, weight")
      .in("id", optionIds);

    if (error) {
      console.error("Gagal menilai Time Rush:", error.message);
      return { ok: false, message: "Gagal menghitung evaluasi jawaban." };
    }
    for (const row of data ?? []) {
      optionMap.set(row.id as string, {
        question_id: row.question_id as string,
        is_correct: Boolean(row.is_correct),
        weight: row.weight as number | null,
      });
    }
  }

  let perfectCount = 0;
  let totalMs = 0;

  const items = answers.map((a, idx) => {
    const clampedMs = Math.max(0, Math.min(TIME_RUSH_MS, Math.round(a.elapsedMs)));
    totalMs += clampedMs;

    const opt = a.optionId ? optionMap.get(a.optionId) : undefined;
    const matchesQuestion = opt && opt.question_id === a.questionId;
    const perfect = Boolean(
      matchesQuestion && (cfg.subtest === "TKP" ? opt.weight === 5 : opt.is_correct === true),
    );
    if (perfect) perfectCount += 1;

    return {
      number: idx + 1,
      elapsedMs: clampedMs,
      perfect,
    };
  });

  const totalQuestions = items.length;
  const accuracyPercent = Math.round((perfectCount / totalQuestions) * 100);
  const totalSeconds = Number((totalMs / 1000).toFixed(1));
  const avgSeconds = Number((totalMs / totalQuestions / 1000).toFixed(1));

  return {
    ok: true,
    result: {
      subtest: cfg.subtest,
      totalQuestions,
      perfectCount,
      accuracyPercent,
      avgSeconds,
      totalSeconds,
      items,
    },
  };
}
