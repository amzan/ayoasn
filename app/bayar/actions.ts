"use server";

import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { rpcErrorCode } from "@/lib/errors";
import { BUNDLE_ID } from "@/lib/payments";
import { createClient } from "@/lib/supabase/server";

async function order(args: { p_package_id: string } | { p_bundle_id: string }) {
  if (!(await getSessionUser())) redirect(`/login?next=${encodeURIComponent("/dashboard")}`);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_order", args);
  if (error) redirect(`/dashboard?error=${rpcErrorCode(error) ?? "UNKNOWN"}`);
  redirect(`/bayar/${(data as { id: string }).id}`);
}

/** Beli satu paket premium (harga dari database) → halaman pembayaran QRIS. */
export async function buyPackage(packageId: string) {
  await order({ p_package_id: packageId });
}

/** Beli bundel "Paket TryOut" → halaman pembayaran QRIS. */
export async function buyBundle() {
  await order({ p_bundle_id: BUNDLE_ID });
}

/** Peserta menyatakan sudah membayar; admin memverifikasi lalu membuka akses (maks. 1×24 jam). */
export async function confirmPayment(orderId: string) {
  if (!(await getSessionUser())) redirect(`/login?next=${encodeURIComponent(`/bayar/${orderId}`)}`);
  const supabase = await createClient();
  const { error } = await supabase.rpc("confirm_payment", { p_order_id: orderId });
  if (error) redirect(`/bayar/${orderId}?error=${rpcErrorCode(error) ?? "UNKNOWN"}`);
  redirect(`/bayar/${orderId}`);
}
