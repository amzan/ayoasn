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

/** Catat pencairan yang sudah ditransfer admin tanpa pengajuan. */
export async function recordPayout(formData: FormData): Promise<ActionResult> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();
  const id = z.uuid().safeParse(str(formData, "affiliate_id"));
  const amount = digits(str(formData, "amount"));
  if (!id.success) return fail("Affiliator tidak valid.");
  if (!Number.isInteger(amount) || amount <= 0) return fail("Isi jumlah pencairan.");

  const { error } = await admin.supabase.rpc("admin_record_payout", {
    p_affiliate_id: id.data,
    p_amount: amount,
    p_note: str(formData, "note") || null,
  });
  if (error) return fail(error);
  refresh();
  return { ok: true, message: "Pencairan dicatat." };
}
