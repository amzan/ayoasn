// Pembelian paket: bundel "Paket TryOut" & "Paket Hemat Tryout". Pembayarannya lewat Mayar (lib/mayar.ts).
import type { createClient } from "@/lib/supabase/server";

/** Bundel bawaan (lihat migrasi 20261205000010_bundles.sql). */
export const BUNDLE_ID = "30000000-0000-4000-8000-000000000001";
/** Paket Hemat Tryout: pembeli hanya mendapat isi saat membeli (migrasi 20261215000030_paket_hemat.sql). */
export const HEMAT_BUNDLE_ID = "30000000-0000-4000-8000-000000000002";
export const BUNDLE_FALLBACK_PRICE = 49000;

export const rupiah = (n: number) => `Rp${n.toLocaleString("id-ID")}`;

type Client = Awaited<ReturnType<typeof createClient>>;

/** Harga & isi bundel (null bila bundel dinonaktifkan). */
export async function getBundle(supabase: Client, id: string = BUNDLE_ID) {
  const { data } = await supabase
    .from("bundles")
    .select("id, title, description, price, bundle_packages(package_id, package:packages(title))")
    .eq("id", id)
    .maybeSingle();
  if (!data) return null;
  // package null = paket belum terbit (disembunyikan RLS).
  const items = data.bundle_packages as unknown as { package_id: string; package: { title: string } | null }[];
  return {
    id: data.id as string,
    title: data.title as string,
    description: (data.description as string | null) ?? "",
    price: data.price as number,
    packageIds: new Set(items.map((b) => b.package_id)),
    packageTitles: items
      .flatMap((b) => b.package?.title ?? [])
      .sort((a, b) => a.localeCompare(b, "id", { numeric: true })),
  };
}
