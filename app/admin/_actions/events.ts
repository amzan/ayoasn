"use server";

import { refresh, revalidatePath, revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { fail, forbidden, getAdminClient, str } from "@/lib/admin/server";
import type { ActionResult } from "@/lib/admin/types";
import { fromWibInput } from "@/lib/events";
import { PACKAGES_TAG } from "@/lib/public-packages";

/** Simpan jadwal (WIB), kuota, dan diskon untuk batch Tryout Akbar tertentu. */
export async function saveToAkbarSettings(eventId: string, formData: FormData): Promise<ActionResult> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();

  const date = str(formData, "date");
  const startsAt = fromWibInput(date, str(formData, "start_time"));
  const endsAt = fromWibInput(date, str(formData, "end_time"));
  if (!startsAt || !endsAt) return fail("Isi tanggal, jam buka, dan jam tutup dengan benar.");
  const quota = Number(str(formData, "quota"));
  const discount = Number(str(formData, "discount_percent") || "0");
  if (!Number.isInteger(quota) || !Number.isInteger(discount)) return fail("Kuota dan diskon harus bilangan bulat.");
  const discountUntil = discount > 0 ? fromWibInput(str(formData, "discount_date"), str(formData, "discount_time")) : null;
  if (discount > 0 && !discountUntil) return fail("Isi tanggal dan jam batas berlaku diskon.");

  const { error } = await admin.supabase.rpc("admin_save_event", {
    p_id: eventId,
    p_starts_at: startsAt,
    p_ends_at: endsAt,
    p_quota: quota,
    p_discount_percent: discount,
    p_discount_until: discountUntil,
    p_bundle_only: formData.get("bundle_only") === "on",
  });
  if (error) return fail(error);

  const bundleId = str(formData, "bundle_pricing_bundle_id");
  if (bundleId) {
    if (!z.uuid().safeParse(bundleId).success) return fail("Bundel tidak valid.");
    const regularPrice = Number(str(formData, "bundle_regular_price"));
    const earlyRaw = str(formData, "bundle_early_bird_price");
    const earlyPrice = earlyRaw && Number(earlyRaw) > 0 ? Number(earlyRaw) : null;
    if (!Number.isInteger(regularPrice) || regularPrice < 1000) {
      return fail("Harga normal bundel minimal Rp1.000.");
    }
    if (earlyPrice !== null && (!Number.isInteger(earlyPrice) || earlyPrice < 1000)) {
      return fail("Harga early bird minimal Rp1.000 (atau kosongkan untuk menonaktifkan).");
    }
    const earlyUntil =
      earlyPrice !== null
        ? fromWibInput(str(formData, "bundle_early_bird_date"), str(formData, "bundle_early_bird_time") || "23:59")
        : null;
    if (earlyPrice !== null && !earlyUntil) {
      return fail("Isi tanggal dan jam batas berlaku harga early bird.");
    }
    const { error: bundleErr } = await admin.supabase.rpc("admin_save_bundle_early_bird", {
      p_bundle_id: bundleId,
      p_regular_price: regularPrice,
      p_early_bird_price: earlyPrice,
      p_early_bird_until: earlyUntil,
    });
    if (bundleErr) return fail(bundleErr);
    revalidatePath("/");
    revalidatePath("/toakbar");
    revalidatePath("/dashboard");
  }

  refresh();
  return { ok: true, message: "Pengaturan Tryout Akbar tersimpan." };
}

/** Buat paket Tryout Akbar dari bank soal untuk batch tertentu (diisi otomatis, terbit bila lengkap). */
export async function createToAkbarPackage(eventId: string): Promise<ActionResult> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();
  const { data, error } = await admin.supabase.rpc("admin_create_event_package", { p_event_id: eventId });
  if (error) return fail(error);
  const r = data as { id: string; created: boolean; added: number; published: boolean };
  revalidateTag(PACKAGES_TAG, "max");
  refresh();
  if (!r.created) return { ok: true, message: "Paket Tryout Akbar untuk batch ini sudah ada." };
  return {
    ok: true,
    message: r.published
      ? `Paket dibuat dengan ${r.added} soal dari bank soal dan sudah siap dipakai.`
      : `Paket dibuat dengan ${r.added} soal, tetapi bank soal belum cukup. Lengkapi soalnya, lalu terbitkan.`,
  };
}

/** Tambah batch Tryout Akbar berikutnya (Batch #2, #3, dst.) dengan template yang sama. */
export async function createNextToAkbarBatch(): Promise<ActionResult> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();
  const { data, error } = await admin.supabase.rpc("admin_create_next_toakbar_batch");
  if (error) return fail(error);
  const r = data as { id: string; batch_number: number; title: string };
  refresh();
  redirect(`/admin/toakbar?batch=${encodeURIComponent(r.id)}`);
}
