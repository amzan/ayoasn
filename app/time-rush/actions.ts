"use server";

import { getSessionUser } from "@/lib/auth";
import { rpcErrorCode, rpcErrorMessage } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";
import {
  getTimeRushConfig,
  TIME_RUSH_MS,
  type TimeRushAnswerInput,
  type TimeRushEvaluation,
  type TimeRushQuestion,
  type TimeRushSubtest,
} from "@/lib/time-rush";

type Fail = { ok: false; message: string; needLogin?: boolean };
const needLogin = (): Fail => ({ ok: false, message: "Masuk dulu untuk memulai Time Rush.", needLogin: true });

/**
 * Mulai sesi Time Rush. Soal diambil & dicatat di database (start_time_rush) atas nama peserta:
 * wajib login, hanya dari paket yang boleh diakses, tanpa kunci jawaban, dan jumlah sesinya dibatasi.
 */
export async function startTimeRush(
  subtest: TimeRushSubtest,
): Promise<{ ok: true; sessionId: string; questions: TimeRushQuestion[] } | Fail> {
  const cfg = getTimeRushConfig(subtest);
  if (!cfg) return { ok: false, message: "Jenis tes tidak valid." };
  if (!(await getSessionUser())) return needLogin();

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("start_time_rush", { p_subtest: cfg.subtest });
  if (error) {
    if (!rpcErrorCode(error)) console.error("Gagal memulai Time Rush:", error.message);
    return { ok: false, message: rpcErrorMessage(error) };
  }
  const res = data as { session_id: string; questions: TimeRushQuestion[] };
  return { ok: true, sessionId: res.session_id, questions: res.questions ?? [] };
}

/** Hitung evaluasi Time Rush: rata-rata waktu per soal & persentase ketepatan nilai sempurna. */
export async function evaluateTimeRush(
  subtest: TimeRushSubtest,
  sessionId: string,
  answers: TimeRushAnswerInput[],
): Promise<{ ok: true; result: TimeRushEvaluation } | Fail> {
  const cfg = getTimeRushConfig(subtest);
  if (!cfg || !Array.isArray(answers) || answers.length === 0 || answers.length > 100) {
    return { ok: false, message: "Data jawaban tidak valid." };
  }
  if (!(await getSessionUser())) return needLogin();

  // Kunci jawaban hanya dibaca di database, dan hanya untuk soal di sesi ini (sekali nilai).
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("evaluate_time_rush", {
    p_session_id: sessionId,
    p_answers: answers.map((a) => ({ question_id: String(a.questionId), option_id: a.optionId ?? null })),
  });
  if (error) {
    if (!rpcErrorCode(error)) console.error("Gagal menilai Time Rush:", error.message);
    return { ok: false, message: rpcErrorMessage(error) };
  }
  const perfectMap = ((data as { perfect?: Record<string, boolean> })?.perfect ?? {}) as Record<string, boolean>;

  let perfectCount = 0;
  let totalMs = 0;

  const items = answers.map((a, idx) => {
    const clampedMs = Math.max(0, Math.min(TIME_RUSH_MS, Math.round(Number(a.elapsedMs) || 0)));
    totalMs += clampedMs;
    const perfect = perfectMap[a.questionId] === true;
    if (perfect) perfectCount += 1;
    return { number: idx + 1, elapsedMs: clampedMs, perfect };
  });

  const totalQuestions = items.length;
  return {
    ok: true,
    result: {
      subtest: cfg.subtest,
      totalQuestions,
      perfectCount,
      accuracyPercent: Math.round((perfectCount / totalQuestions) * 100),
      avgSeconds: Number((totalMs / totalQuestions / 1000).toFixed(1)),
      totalSeconds: Number((totalMs / 1000).toFixed(1)),
      items,
    },
  };
}
