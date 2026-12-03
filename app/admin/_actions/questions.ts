"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { issueMessages, questionSchema } from "@/lib/admin/question-input";
import { fail, forbidden, getAdminClient } from "@/lib/admin/server";
import type { ActionResult } from "@/lib/admin/types";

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

export async function setQuestionActive(id: string, active: boolean): Promise<ActionResult> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();
  const { error } = await admin.supabase.from("questions").update({ is_active: active }).eq("id", id);
  if (error) return fail(error);
  refresh();
  return { ok: true };
}
