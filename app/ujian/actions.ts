"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { rpcErrorCode } from "@/lib/errors";
import { createMayarPayment } from "@/lib/mayar";
import { createClient } from "@/lib/supabase/server";

/** Mulai (atau lanjutkan) ujian; server menentukan soal, urutan, dan batas waktu. */
export async function startExam(packageId: string, returnTo = "/dashboard") {
  const back = returnTo.startsWith("/") && !returnTo.startsWith("//") ? returnTo : "/dashboard";
  if (!(await getSessionUser())) redirect(`/login?next=${encodeURIComponent(back)}`);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("start_attempt", { p_package_id: packageId });
  if (error) redirect(`${back}${back.includes("?") ? "&" : "?"}error=${rpcErrorCode(error) ?? "UNKNOWN"}`);
  redirect(`/ujian/${data as string}`);
}

/** Beli paket premium: buat order (harga dari database), lalu ke halaman bayar QRIS Mayar. */
export async function buyPackage(packageId: string) {
  const user = await getSessionUser();
  if (!user) redirect(`/login?next=${encodeURIComponent("/dashboard")}`);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_order", { p_package_id: packageId });
  if (error) redirect(`/dashboard?error=${rpcErrorCode(error) ?? "UNKNOWN"}`);
  const order = data as { id: string; amount: number; title: string };

  // Di balik proxy (Helipod) origin server adalah 0.0.0.0:3000, jadi ambil domain publik dari header.
  const h = await headers();
  const base = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
  const checkoutUrl = await createMayarPayment({
    ...order,
    email: user.email,
    redirectUrl: `${base}/dashboard?bayar=sukses`,
  });
  redirect(checkoutUrl ?? "/dashboard?error=PAYMENT_UNAVAILABLE");
}
