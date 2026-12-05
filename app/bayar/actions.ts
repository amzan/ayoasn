"use server";

import { redirect } from "next/navigation";
import { createClient as createServiceClient } from "@supabase/supabase-js";
import { getSessionUser } from "@/lib/auth";
import { SUPABASE_URL } from "@/lib/env";
import { rpcErrorCode } from "@/lib/errors";
import { BUNDLE_ID, PAYMENT_TRIAL } from "@/lib/payments";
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

/** UJI COBA: anggap QRIS sudah dibayar lalu buka akses paket. Mati bila PAYMENT_TRIAL=false. */
export async function simulatePayment(orderId: string) {
  const user = await getSessionUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/bayar/${orderId}`)}`);
  if (!PAYMENT_TRIAL || !process.env.SUPABASE_SECRET_KEY) redirect(`/bayar/${orderId}?error=PAYMENT_UNAVAILABLE`);

  // RLS: peserta hanya bisa membaca order miliknya sendiri.
  const supabase = await createClient();
  const { data: o } = await supabase
    .from("orders")
    .select("id, amount, user_id")
    .eq("id", orderId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!o) redirect("/dashboard");

  const service = createServiceClient(SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await service.rpc("fulfill_order", { p_order_id: o.id, p_amount: o.amount });
  if (error) {
    console.error("Simulasi pembayaran gagal:", orderId, error.message);
    redirect(`/bayar/${orderId}?error=PAYMENT_UNAVAILABLE`);
  }
  redirect(`/bayar/${orderId}`);
}
