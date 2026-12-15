"use server";

import { refresh, revalidateTag } from "next/cache";
import { fail, forbidden, getAdminClient, str } from "@/lib/admin/server";
import type { ActionResult } from "@/lib/admin/types";
import { fromWibInput, TO_AKBAR_ID } from "@/lib/events";
import { PACKAGES_TAG } from "@/lib/public-packages";

/** Simpan jadwal (WIB), kuota, dan diskon Tryout Akbar. */
export async function saveToAkbarSettings(formData: FormData): Promise<ActionResult> {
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
    p_id: TO_AKBAR_ID,
    p_starts_at: startsAt,
    p_ends_at: endsAt,
    p_quota: quota,
    p_discount_percent: discount,
    p_discount_until: discountUntil,
  });
  if (error) return fail(error);
  refresh();
  return { ok: true, message: "Pengaturan Tryout Akbar tersimpan." };
}

/** Buat paket Tryout Akbar dari bank soal (diisi otomatis, terbit bila lengkap). */
export async function createToAkbarPackage(): Promise<ActionResult> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();
  const { data, error } = await admin.supabase.rpc("admin_create_event_package", { p_event_id: TO_AKBAR_ID });
  if (error) return fail(error);
  const r = data as { id: string; created: boolean; added: number; published: boolean };
  revalidateTag(PACKAGES_TAG, "max");
  refresh();
  if (!r.created) return { ok: true, message: "Paket Tryout Akbar sudah ada." };
  return {
    ok: true,
    message: r.published
      ? `Paket dibuat dengan ${r.added} soal dari bank soal dan sudah siap dipakai.`
      : `Paket dibuat dengan ${r.added} soal, tetapi bank soal belum cukup. Lengkapi soalnya, lalu terbitkan.`,
  };
}
