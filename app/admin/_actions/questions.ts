"use server";

import { refresh, updateTag } from "next/cache";
import { z } from "zod";
import { issueMessages, QUESTION_DIFFICULTIES, type QuestionDifficulty, questionSchema } from "@/lib/admin/question-input";
import { fail, forbidden, getAdminClient } from "@/lib/admin/server";
import type { ActionResult } from "@/lib/admin/types";
import { TRYOUT_HOLD_TAG } from "@/lib/tryout-hold";

const idSchema = z.uuid();

export async function saveQuestion(
  id: string | null,
  input: unknown,
  intent: "stay" | "again" = "stay",
): Promise<ActionResult<{ id: string }>> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();
  if (id !== null && !idSchema.safeParse(id).success) return fail("Soal tidak ditemukan.");

  const parsed = questionSchema.safeParse(input);
  if (!parsed.success) return fail(issueMessages(parsed.error).join(" "));

  const { data, error } = await admin.supabase.rpc("admin_save_question", { p_id: id, p_data: parsed.data });
  if (error) return fail(error);
  const savedId = data as string;

  if (intent === "again") {
    // saved = penanda unik agar form baru dirender ulang dalam keadaan kosong.
    const qs = new URLSearchParams({ subtest: parsed.data.subtest, saved: Date.now().toString(36) });
    if (parsed.data.topic_id) qs.set("topic", parsed.data.topic_id);
    return { ok: true, redirectTo: `/admin/soal/baru?${qs}` };
  }
  if (!id) return { ok: true, redirectTo: `/admin/soal/${savedId}?saved=1` };

  refresh();
  return { ok: true, message: "Perubahan soal tersimpan.", data: { id: savedId } };
}

export async function deleteQuestion(id: string): Promise<ActionResult> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();
  const { error } = await admin.supabase.rpc("admin_delete_question", { p_id: id });
  if (error) return fail(error);
  return { ok: true, redirectTo: "/admin/soal?deleted=1" };
}

/** Hapus banyak soal sekaligus (termasuk yang pernah dikerjakan peserta). */
export async function deleteQuestionsBulk(ids: string[]): Promise<ActionResult> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();
  const valid = [...new Set(ids.filter((id) => idSchema.safeParse(id).success))];
  if (valid.length === 0) return fail("Pilih minimal satu soal untuk dihapus.");

  const { data, error } = await admin.supabase.rpc("admin_delete_questions", { p_ids: valid });
  if (error) return fail(error);
  const deleted = Number((data as { deleted?: number } | null)?.deleted ?? 0);
  refresh();
  return { ok: true, message: `${deleted} soal berhasil dihapus.` };
}

/** Ubah tingkat kesulitan banyak soal sekaligus (dan hitung ulang kesulitan paket terkait). */
export async function setQuestionsDifficultyBulk(
  ids: string[],
  difficulty: QuestionDifficulty,
): Promise<ActionResult> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();
  const valid = [...new Set(ids.filter((id) => idSchema.safeParse(id).success))];
  if (valid.length === 0) return fail("Pilih minimal satu soal terlebih dahulu.");
  if (!QUESTION_DIFFICULTIES.includes(difficulty)) return fail("Tingkat kesulitan tidak valid.");

  const { data, error } = await admin.supabase.rpc("admin_set_questions_difficulty", {
    p_ids: valid,
    p_difficulty: difficulty,
  });
  if (error) return fail(error);
  const updated = Number((data as { updated?: number } | null)?.updated ?? 0);
  refresh();
  return { ok: true, message: `Tingkat kesulitan ${updated} soal diperbarui.` };
}

/** Aktifkan atau matikan mode Hold sementara untuk semua paket tryout. */
export async function setTryoutHold(hold: boolean): Promise<ActionResult> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();
  const { error } = await admin.supabase.rpc("admin_set_tryout_hold", { p_hold: hold });
  if (error) return fail(error);
  updateTag(TRYOUT_HOLD_TAG);
  refresh();
  return {
    ok: true,
    message: hold
      ? "Mode Hold aktif. Semua paket tryout ditahan sementara."
      : "Mode Hold dimatikan. Semua paket tryout kembali dapat dikerjakan.",
  };
}

export async function setQuestionActive(id: string, active: boolean): Promise<ActionResult> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();
  const { error } = await admin.supabase.from("questions").update({ is_active: active }).eq("id", id);
  if (error) return fail(error);
  refresh();
  return { ok: true };
}
