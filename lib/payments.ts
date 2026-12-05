// Pembelian paket: bundel "Paket TryOut" dan mode uji coba pembayaran.
import type { createClient } from "@/lib/supabase/server";

/** Bundel bawaan (lihat migrasi 20261205000010_bundles.sql). */
export const BUNDLE_ID = "30000000-0000-4000-8000-000000000001";
export const BUNDLE_FALLBACK_PRICE = 49000;

/**
 * Uji coba: halaman bayar menampilkan QRIS fiktif + tombol "simulasikan pembayaran" yang langsung
 * melunasi order. Matikan (PAYMENT_TRIAL=false) sebelum menerima pembayaran sungguhan.
 */
export const PAYMENT_TRIAL = process.env.PAYMENT_TRIAL !== "false";

export const rupiah = (n: number) => `Rp${n.toLocaleString("id-ID")}`;

type Client = Awaited<ReturnType<typeof createClient>>;

/** Harga & isi bundel (null bila bundel dinonaktifkan). */
export async function getBundle(supabase: Client) {
  const { data } = await supabase
    .from("bundles")
    .select("id, title, price, bundle_packages(package_id)")
    .eq("id", BUNDLE_ID)
    .maybeSingle();
  if (!data) return null;
  return {
    id: data.id as string,
    title: data.title as string,
    price: data.price as number,
    packageIds: new Set((data.bundle_packages as { package_id: string }[]).map((b) => b.package_id)),
  };
}
