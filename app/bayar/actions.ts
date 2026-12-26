"use server";

import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { rpcErrorCode } from "@/lib/errors";
import { closeMayarPayment, getMayarCheckoutUrl, isMayarConfigured, isOrderExpired } from "@/lib/mayar";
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

/** Beli bundel berdasarkan ID → halaman pembayaran. */
export async function buyBundleById(bundleId: string) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(bundleId)) {
    redirect("/dashboard?error=NOT_FOR_SALE");
  }
  await order({ p_bundle_id: bundleId });
}

/** Beli bundel "Paket TryOut" → halaman pembayaran. */
export async function buyBundle() {
  await order({ p_bundle_id: BUNDLE_ID });
}

/** Beli bundel "Paket Hemat Tryout" → halaman pembayaran. */
export async function buyHematBundle() {
  await order({ p_bundle_id: HEMAT_BUNDLE_ID });
}

/** Nominal order akan berubah: tutup dulu tautan bayar yang sudah dibuat. */
async function closePaymentLink(supabase: Awaited<ReturnType<typeof createClient>>, orderId: string, userId: string) {
  const { data } = await supabase
    .from("orders")
    .select("mayar_id")
    .eq("id", orderId)
    .eq("user_id", userId) // RLS juga mengizinkan admin membaca order orang lain
    .eq("status", "pending")
    .maybeSingle();
  if (data?.mayar_id && !(await closeMayarPayment(orderId, data.mayar_id))) {
    redirect(`/bayar/${orderId}?error=PAYMENT_LINK_OPEN`);
  }
}

/** Terapkan kode voucher ke order pending milik peserta. */
export async function applyVoucher(orderId: string, formData: FormData) {
  const user = await getSessionUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/bayar/${orderId}`)}`);
  const code = String(formData.get("code") ?? "").trim().toUpperCase();
  if (!code) redirect(`/bayar/${orderId}?error=VOUCHER_INVALID`);
  const supabase = await createClient();
  await closePaymentLink(supabase, orderId, user.id);
  const { error } = await supabase.rpc("apply_order_voucher", { p_order_id: orderId, p_code: code });
  if (error) redirect(`/bayar/${orderId}?error=${rpcErrorCode(error) ?? "VOUCHER_INVALID"}`);
  redirect(`/bayar/${orderId}?voucher=ok`);
}

/** Hapus kode voucher dari order pending milik peserta. */
export async function removeVoucher(orderId: string) {
  const user = await getSessionUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/bayar/${orderId}`)}`);
  const supabase = await createClient();
  await closePaymentLink(supabase, orderId, user.id);
  const { error } = await supabase.rpc("remove_order_voucher", { p_order_id: orderId });
  if (error) redirect(`/bayar/${orderId}?error=${rpcErrorCode(error) ?? "UNKNOWN"}`);
  redirect(`/bayar/${orderId}`);
}

/** Buka checkout Mayar untuk order pending milik peserta. Selain QRIS dikenai biaya layanan. */
export async function payWithMayar(orderId: string, qris: boolean) {
  const user = await getSessionUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/bayar/${orderId}`)}`);
  const supabase = await createClient();
  const { data } = await supabase
    .from("orders")
    .select("id, amount, status, mayar_id, created_at, package:packages(title), bundle:bundles(title), voucher:vouchers(user_id, ends_at)")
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
    voucher: { user_id: string | null; ends_at: string } | null;
  };
  if (o.status !== "pending") redirect(`/bayar/${o.id}`);
  if (isOrderExpired(o.created_at)) redirect(`/bayar/${o.id}?error=ORDER_EXPIRED`);

  // Voucher dari game hangus saat masa pakainya habis, walau sudah terpasang. Voucher biasa tidak terpengaruh.
  const voucherEndsAt = o.voucher?.user_id ? o.voucher.ends_at : undefined;
  if (voucherEndsAt && Date.now() >= new Date(voucherEndsAt).getTime()) redirect(`/bayar/${o.id}?error=VOUCHER_EXPIRED`);

  const url = isMayarConfigured()
    ? await getMayarCheckoutUrl({
        id: o.id,
        amount: o.amount,
        title: o.bundle?.title ?? o.package?.title ?? "Paket tryout",
        email: user.email,
        mayarId: o.mayar_id,
        qris: qris === true,
        createdAt: o.created_at,
        voucherEndsAt,
      })
    : null;
  redirect(url ?? `/bayar/${o.id}?error=PAYMENT_UNAVAILABLE`);
}
