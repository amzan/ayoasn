"use server";

import { refresh, updateTag } from "next/cache";
import { fail, forbidden, getAdminClient, str } from "@/lib/admin/server";
import type { ActionResult } from "@/lib/admin/types";
import { FLASH_SALE_TAG } from "@/lib/flash-sale";

function parseWibDatetime(raw: string): string | null {
  if (!raw) return null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(raw)) return null;
  const d = new Date(`${raw}:00+07:00`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Simpan pengaturan diskon Flash Sale beserta batas tanggal & jam (WIB). */
export async function saveFlashSale(formData: FormData): Promise<ActionResult> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();

  const active = formData.get("active") === "on";
  const title = str(formData, "title") || "Flash Sale";
  const discountPercent = Number(str(formData, "discount_percent") || "0");
  const startsRaw = str(formData, "starts_at");
  const endsRaw = str(formData, "ends_at");

  if (title.length > 80) return fail("Judul promo maksimal 80 karakter.");
  if (!Number.isInteger(discountPercent) || discountPercent < 0 || discountPercent > 90) {
    return fail("Diskon harus berupa bilangan bulat antara 0% hingga 90%.");
  }

  const startsAt = startsRaw ? parseWibDatetime(startsRaw) : null;
  if (startsRaw && !startsAt) return fail("Format waktu mulai tidak valid.");

  const endsAt = endsRaw ? parseWibDatetime(endsRaw) : null;
  if (endsRaw && !endsAt) return fail("Format batas waktu berakhir tidak valid.");

  if (active) {
    if (discountPercent <= 0) return fail("Diskon minimal 1% saat Flash Sale diaktifkan.");
    if (!endsAt) return fail("Tentukan tanggal dan jam berakhirnya Flash Sale.");
    if (startsAt && new Date(endsAt).getTime() <= new Date(startsAt).getTime()) {
      return fail("Waktu berakhir harus lebih lambat dari waktu mulai.");
    }
  }

  const { error } = await admin.supabase.rpc("admin_save_flash_sale", {
    p_active: active,
    p_title: title,
    p_discount_percent: discountPercent,
    p_starts_at: startsAt,
    p_ends_at: endsAt,
  });
  if (error) return fail(error);

  updateTag(FLASH_SALE_TAG);
  refresh();
  return {
    ok: true,
    message: active ? "Flash Sale diaktifkan dan timer beranda diperbarui." : "Flash Sale dinonaktifkan.",
  };
}
