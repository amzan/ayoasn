// Pembelian paket: bundel "Paket TryOut" & "Paket Hemat Tryout". Pembayarannya lewat Mayar (lib/mayar.ts).
import type { createClient } from "@/lib/supabase/server";

/** Bundel bawaan (lihat migrasi 20261205000010_bundles.sql). */
export const BUNDLE_ID = "30000000-0000-4000-8000-000000000001";
/** Paket Hemat Tryout: pembeli hanya mendapat isi saat membeli (migrasi 20261215000030_paket_hemat.sql). */
export const HEMAT_BUNDLE_ID = "30000000-0000-4000-8000-000000000002";
export const BUNDLE_FALLBACK_PRICE = 49000;

/** Biaya layanan untuk metode selain QRIS, di luar orders.amount: tidak ikut diskon, voucher, maupun komisi affiliate. */
export const CONVENIENCE_FEE = 500;

export const rupiah = (n: number) => `Rp${n.toLocaleString("id-ID")}`;

type Client = Awaited<ReturnType<typeof createClient>>;

export interface PublicBundle {
  id: string;
  title: string;
  description: string;
  price: number;
  grantsNewPackages: boolean;
  packageIds: Set<string>;
  packageTitles: string[];
}

function mapBundleRow(data: {
  id: string;
  title: string;
  description?: string | null;
  price: number;
  grants_new_packages?: boolean;
  bundle_packages: unknown;
}): PublicBundle {
  // package null = paket belum terbit (disembunyikan RLS).
  const items = (data.bundle_packages ?? []) as { package_id: string; package: { title: string } | null }[];
  return {
    id: data.id,
    title: data.title,
    description: data.description ?? "",
    price: data.price,
    grantsNewPackages: Boolean(data.grants_new_packages),
    packageIds: new Set(items.map((b) => b.package_id)),
    packageTitles: items
      .flatMap((b) => b.package?.title ?? [])
      .sort((a, b) => a.localeCompare(b, "id", { numeric: true })),
  };
}

/** Harga & isi bundel (null bila bundel dinonaktifkan). */
export async function getBundle(supabase: Client, id: string = BUNDLE_ID) {
  const { data } = await supabase
    .from("bundles")
    .select("id, title, description, price, grants_new_packages, bundle_packages(package_id, package:packages(title))")
    .eq("id", id)
    .maybeSingle();
  if (!data) return null;
  return mapBundleRow(data);
}

/** Semua bundel aktif untuk halaman publik, diurutkan dari yang paling lama/utama. */
export async function listActiveBundles(supabase: Client): Promise<PublicBundle[]> {
  const { data } = await supabase
    .from("bundles")
    .select("id, title, description, price, grants_new_packages, bundle_packages(package_id, package:packages(title))")
    .eq("is_active", true)
    .order("created_at", { ascending: true });
  return (data ?? []).map(mapBundleRow);
}
