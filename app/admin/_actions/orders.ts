"use server";

import { refresh } from "next/cache";
import { after } from "next/server";
import { fail, forbidden, getAdminClient } from "@/lib/admin/server";
import type { ActionResult } from "@/lib/admin/types";
import { pushPaidOrder } from "@/lib/push";

/** Pembayaran sudah dicek manual (mis. di dashboard Mayar): lunasi order dan buka akses paket. */
export async function approveOrder(orderId: string): Promise<ActionResult> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();
  const { error } = await admin.supabase.rpc("admin_approve_order", { p_order_id: orderId });
  if (error) return fail(error);
  after(() => pushPaidOrder(orderId));
  refresh();
  return { ok: true };
}

/** Pembayaran tidak ditemukan: batalkan order (peserta mendapat notifikasi). */
export async function rejectOrder(orderId: string): Promise<ActionResult> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();
  const { error } = await admin.supabase.rpc("admin_reject_order", { p_order_id: orderId });
  if (error) return fail(error);
  refresh();
  return { ok: true };
}
