"use server";

import { refresh, revalidateTag } from "next/cache";
import { PACKAGES_TAG } from "@/lib/public-packages";
import { z } from "zod";
import { packageSchema } from "@/lib/admin/package-input";
import { issueMessages } from "@/lib/admin/question-input";
import { fail, forbidden, getAdminClient } from "@/lib/admin/server";
import type { ActionResult } from "@/lib/admin/types";

const uuid = z.uuid();

export async function savePackage(id: string | null, input: unknown): Promise<ActionResult<{ id: string }>> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();
  if (id !== null && !uuid.safeParse(id).success) return fail("Paket tidak ditemukan.");

  const parsed = packageSchema.safeParse(input);
  if (!parsed.success) return fail(issueMessages(parsed.error).join(" "));

  const { data, error } = await admin.supabase.rpc("admin_save_package", { p_id: id, p_data: parsed.data });
  if (error) return fail(error);
  // admin_save_package tidak mengenal is_practice: simpan terpisah (RLS: admin boleh mengubah packages).
  const { error: kindErr } = await admin.supabase
    .from("packages")
    .update({ is_practice: parsed.data.is_practice })
    .eq("id", id ?? (data as string));
  if (kindErr) return fail(kindErr);
  revalidateTag(PACKAGES_TAG, "max"); // halaman publik /tryout/[slug] & sitemap

  if (!id) {
    // Paket baru langsung diisi soal (prioritas: belum/jarang terpakai, sub topik proporsional).
    // Gagal mengisi tidak membatalkan paket; admin masih bisa mengisi manual.
    await admin.supabase.rpc("admin_autofill_package", { p_package_id: data as string });
    return { ok: true, redirectTo: `/admin/paket/${data as string}/soal?created=1` };
  }
  refresh();
  return { ok: true, message: "Paket tersimpan.", data: { id } };
}

export async function deletePackage(id: string): Promise<ActionResult> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();
  const { error } = await admin.supabase.rpc("admin_delete_package", { p_id: id });
  if (error) return fail(error);
  revalidateTag(PACKAGES_TAG, "max");
  return { ok: true, redirectTo: "/admin/paket?deleted=1" };
}

/** Terbitkan / batalkan terbit tanpa membuka form (validasi kelengkapan tetap di database). */
export async function setPackagePublished(id: string, publish: boolean): Promise<ActionResult> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();
  if (!publish) {
    const { error } = await admin.supabase.from("packages").update({ is_published: false }).eq("id", id);
    if (error) return fail(error);
  } else {
    const { data: status, error: stErr } = await admin.supabase.rpc("admin_package_status", { p_package_id: id });
    if (stErr) return fail(stErr);
    const missing = (status as { subtest: string; question_count: number; assigned: number }[]).filter(
      (s) => s.assigned < s.question_count,
    );
    if (missing.length) {
      return fail(
        `Paket belum lengkap: ${missing.map((s) => `${s.subtest} ${s.assigned}/${s.question_count}`).join(", ")}. ` +
          "Lengkapi soal dulu sebelum diterbitkan.",
      );
    }
    const { error } = await admin.supabase.from("packages").update({ is_published: true }).eq("id", id);
    if (error) return fail(error);
  }
  revalidateTag(PACKAGES_TAG, "max");
  refresh();
  return { ok: true };
}

export async function addPackageQuestions(packageId: string, formData: FormData): Promise<ActionResult> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();
  const ids = formData.getAll("question_id").filter((v): v is string => typeof v === "string" && uuid.safeParse(v).success);
  if (ids.length === 0) return fail("Centang minimal satu soal.");

  const { data, error } = await admin.supabase.rpc("admin_add_package_questions", {
    p_package_id: packageId,
    p_question_ids: ids,
  });
  if (error) return fail(error);
  refresh();
  return { ok: true, message: `${data as number} soal ditambahkan ke paket.` };
}

export async function removePackageQuestion(packageId: string, questionId: string): Promise<ActionResult> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();
  const { error } = await admin.supabase.rpc("admin_remove_package_question", {
    p_package_id: packageId,
    p_question_id: questionId,
  });
  if (error) return fail(error);
  refresh();
  return { ok: true };
}

export async function movePackageQuestion(packageId: string, questionId: string, direction: -1 | 1): Promise<ActionResult> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();
  const { error } = await admin.supabase.rpc("admin_move_package_question", {
    p_package_id: packageId,
    p_question_id: questionId,
    p_direction: direction,
  });
  if (error) return fail(error);
  refresh();
  return { ok: true };
}

export async function autofillPackage(packageId: string): Promise<ActionResult> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();
  const { data, error } = await admin.supabase.rpc("admin_autofill_package", { p_package_id: packageId });
  if (error) return fail(error);
  refresh();
  const n = data as number;
  return {
    ok: true,
    message: n > 0 ? `${n} soal acak ditambahkan.` : "Tidak ada soal tambahan: paket sudah lengkap atau bank soal kurang.",
  };
}
