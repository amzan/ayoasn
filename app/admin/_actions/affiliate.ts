"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { fail, forbidden, getAdminClient, str } from "@/lib/admin/server";
import type { ActionResult } from "@/lib/admin/types";

const digits = (v: string) => Number(v.replace(/[^\d.]/g, ""));

/** Ubah persen komisi & minimal pencairan. Berlaku untuk pembelian berikutnya. */
export async function saveAffiliateSettings(formData: FormData): Promise<ActionResult> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();
  const rate = digits(str(formData, "rate"));
  const min = digits(str(formData, "min_payout"));
  if (!Number.isFinite(rate) || rate < 0 || rate > 100) return fail("Komisi harus 0–100%.");
  if (!Number.isInteger(min) || min < 0) return fail("Minimal pencairan tidak valid.");

  const { error } = await admin.supabase.rpc("admin_save_affiliate_settings", { p_rate: rate, p_min_payout: min });
  if (error) return fail(error);
  refresh();
  return { ok: true, message: "Pengaturan affiliate disimpan." };
}

const marketingKitUrl = z.union([z.literal(""), z.url({ protocol: /^https$/ }).max(2000)]);

/** Ubah tautan marketing kit di halaman affiliate peserta. Kosong = tombol disembunyikan. */
export async function saveMarketingKit(formData: FormData): Promise<ActionResult> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();
  const url = marketingKitUrl.safeParse(str(formData, "marketing_kit_url").trim());
  if (!url.success) return fail("Tautan tidak valid. Gunakan alamat lengkap yang diawali https://");

  const { error } = await admin.supabase.rpc("admin_save_marketing_kit", { p_url: url.data });
  if (error) return fail(error);
  refresh();
  return { ok: true, message: url.data ? "Tautan marketing kit disimpan." : "Tombol marketing kit disembunyikan." };
}

/** Tandai pengajuan sudah ditransfer (paid) atau ditolak (rejected). */
export async function processPayout(formData: FormData): Promise<ActionResult> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();
  const id = z.uuid().safeParse(str(formData, "id"));
  const status = z.enum(["paid", "rejected"]).safeParse(str(formData, "status"));
  if (!id.success || !status.success) return fail("Data tidak valid.");

  const { error } = await admin.supabase.rpc("admin_process_payout", {
    p_payout_id: id.data,
    p_status: status.data,
    p_note: str(formData, "note") || null,
  });
  if (error) return fail(error);
  refresh();
  return { ok: true, message: status.data === "paid" ? "Pencairan dicatat sudah dibayar." : "Pengajuan ditolak." };
}
