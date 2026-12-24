"use server";

import { refresh } from "next/cache";
import { getSessionUser } from "@/lib/auth";
import { rpcErrorMessage } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";

export async function submitTryoutReview(
  attemptId: string,
  rating: number,
  comment: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "Silakan masuk terlebih dahulu." };
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return { ok: false, error: "Pilih rating kepuasan 1–5 bintang terlebih dahulu." };
  }
  const trimmed = comment.trim();
  if (trimmed.length > 300) {
    return { ok: false, error: "Komentar maksimal 300 karakter." };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("submit_tryout_review", {
    p_attempt_id: attemptId,
    p_rating: rating,
    p_comment: trimmed,
  });
  if (error) return { ok: false, error: rpcErrorMessage(error) };

  refresh();
  return { ok: true };
}
