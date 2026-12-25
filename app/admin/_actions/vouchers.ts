"use server";

import { refresh } from "next/cache";
import { fail, forbidden, getAdminClient, str } from "@/lib/admin/server";
import type { ActionResult } from "@/lib/admin/types";

function parseWibDatetime(raw: string): string | null {
  if (!raw) return null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(raw)) return null;
  const d = new Date(`${raw}:00+07:00`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Buat atau perbarui kode voucher diskon. */
export async function saveVoucher(id: string | null, formData: FormData): Promise<ActionResult> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();

  const code = str(formData, "code").toUpperCase();
  const description = str(formData, "description");
  const discountType = str(formData, "discount_type") === "fixed" ? "fixed" : "percent";
  const discountValue = Number(str(formData, "discount_value") || "0");
  const startsRaw = str(formData, "starts_at");
  const endsRaw = str(formData, "ends_at");
  const isActive = formData.get("is_active") === "on";
  const isPublic = formData.get("is_public") === "on";

  if (!/^[A-Z0-9_-]{3,32}$/.test(code)) {
    return fail("Kode voucher harus 3–32 karakter (huruf, angka, _ atau -).");
  }
  if (description.length > 200) return fail("Deskripsi voucher maksimal 200 karakter.");
  if (!Number.isInteger(discountValue)) return fail("Nilai potongan harus bilangan bulat.");
  if (discountType === "percent" && (discountValue < 1 || discountValue > 90)) {
    return fail("Persentase potongan harus 1% sampai 90%.");
  }
  if (discountType === "fixed" && discountValue < 1000) {
    return fail("Nominal potongan minimal Rp1.000.");
  }

  const startsAt = startsRaw ? parseWibDatetime(startsRaw) : null;
  if (startsRaw && !startsAt) return fail("Format waktu mulai tidak valid.");
  const endsAt = parseWibDatetime(endsRaw);
  if (!endsAt) return fail("Tentukan tanggal dan jam berakhirnya voucher.");
  if (startsAt && new Date(endsAt).getTime() <= new Date(startsAt).getTime()) {
    return fail("Waktu berakhir harus lebih lambat dari waktu mulai.");
  }

  const { error } = await admin.supabase.rpc("admin_save_voucher", {
    p_id: id,
    p_code: code,
    p_description: description,
    p_discount_type: discountType,
    p_discount_value: discountValue,
    p_starts_at: startsAt,
    p_ends_at: endsAt,
    p_is_active: isActive,
    p_is_public: isPublic,
  });
  if (error) return fail(error);

  refresh();
  return { ok: true, message: id ? `Voucher ${code} diperbarui.` : `Voucher ${code} dibuat.` };
}

/** Hapus voucher. */
export async function deleteVoucher(id: string): Promise<ActionResult> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();
  const { error } = await admin.supabase.rpc("admin_delete_voucher", { p_id: id });
  if (error) return fail(error);
  refresh();
  return { ok: true, message: "Voucher dihapus." };
}
