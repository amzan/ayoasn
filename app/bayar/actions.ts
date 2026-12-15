"use server";

import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { rpcErrorCode } from "@/lib/errors";
import { getMayarCheckoutUrl, isMayarConfigured, isOrderExpired } from "@/lib/mayar";
import { BUNDLE_ID, HEMAT_BUNDLE_ID } from "@/lib/payments";
import { createClient } from "@/lib/supabase/server";

async function order(args: { p_package_id: string } | { p_bundle_id: string }) {
  if (!(await getSessionUser())) redirect(`/login?next=${encodeURIComponent("/dashboard")}`);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_order", args);
  if (error) redirect(`/dashboard?error=${rpcErrorCode(error) ?? "UNKNOWN"}`);
  redirect(`/bayar/${(data as { id: string }).id}`);
}

/** Beli satu paket premium (harga dari database) → halaman pembayaran. */
export async function buyPackage(packageId: string) {
  await order({ p_package_id: packageId });
}

/** Beli bundel "Paket TryOut" → halaman pembayaran. */
export async function buyBundle() {
  await order({ p_bundle_id: BUNDLE_ID });
}

/** Beli bundel "Paket Hemat Tryout" → halaman pembayaran. */
export async function buyHematBundle() {
  await order({ p_bundle_id: HEMAT_BUNDLE_ID });
}

/** Buka checkout Mayar untuk order pending milik peserta. */
export async function payWithMayar(orderId: string) {
  const user = await getSessionUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/bayar/${orderId}`)}`);
  const supabase = await createClient();
  const { data } = await supabase
    .from("orders")
    .select("id, amount, status, mayar_id, created_at, package:packages(title), bundle:bundles(title)")
    .eq("id", orderId)
    .eq("user_id", user.id) // RLS juga mengizinkan admin membaca order orang lain
    .maybeSingle();
  if (!data) redirect("/dashboard?error=ORDER_NOT_FOUND");
  const o = data as unknown as {
    id: string;
    amount: number;
    status: string;
    mayar_id: string | null;
    created_at: string;
    package: { title: string } | null;
    bundle: { title: string } | null;
  };
  if (o.status !== "pending") redirect(`/bayar/${o.id}`);
  if (isOrderExpired(o.created_at)) redirect(`/bayar/${o.id}?error=ORDER_EXPIRED`);

  const url = isMayarConfigured()
    ? await getMayarCheckoutUrl({
        id: o.id,
        amount: o.amount,
        title: o.bundle?.title ?? o.package?.title ?? "Paket tryout",
        email: user.email,
        mayarId: o.mayar_id,
        createdAt: o.created_at,
      })
    : null;
  redirect(url ?? `/bayar/${o.id}?error=PAYMENT_UNAVAILABLE`);
}

/** QRIS statis (Mayar belum dikonfigurasi): peserta menyatakan sudah membayar; admin memverifikasi lalu membuka akses (maks. 1×24 jam). */
export async function confirmPayment(orderId: string) {
  if (!(await getSessionUser())) redirect(`/login?next=${encodeURIComponent(`/bayar/${orderId}`)}`);
  const supabase = await createClient();
  const { error } = await supabase.rpc("confirm_payment", { p_order_id: orderId });
  if (error) redirect(`/bayar/${orderId}?error=${rpcErrorCode(error) ?? "UNKNOWN"}`);
  redirect(`/bayar/${orderId}`);
}
