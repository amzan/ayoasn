// Pembelian paket: bundel "Paket TryOut" & "Paket Hemat Tryout". Pembayarannya lewat Mayar (lib/mayar.ts).
import type { createClient } from "@/lib/supabase/server";

/** Bundel bawaan (lihat migrasi 20261205000010_bundles.sql). */
export const BUNDLE_ID = "30000000-0000-4000-8000-000000000001";
/** Paket Hemat Tryout: pembeli hanya mendapat isi saat membeli (migrasi 20261215000030_paket_hemat.sql). */
export const HEMAT_BUNDLE_ID = "30000000-0000-4000-8000-000000000002";
export const BUNDLE_FALLBACK_PRICE = 49000;

export const rupiah = (n: number) => `Rp${n.toLocaleString("id-ID")}`;

type Client = Awaited<ReturnType<typeof createClient>>;

export interface BundleEvent {
  id: string;
  title: string;
  starts_at: string;
  ends_at: string;
}
/** Potongan select untuk acara bundel (migrasi 20270101000061_bundle_events.sql). */
export const BUNDLE_EVENTS = "bundle_events(event:events(id, title, starts_at, ends_at))";

/** Acara bundel yang belum berakhir, urut jadwal. */
export function openBundleEvents(rows: unknown): BundleEvent[] {
  return ((rows ?? []) as { event: BundleEvent | null }[])
    .flatMap((r) => r.event ?? [])
    .filter((e) => new Date(e.ends_at) > new Date())
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
}

export interface PublicBundle {
  id: string;
  title: string;
  description: string;
  /** Harga aktif saat ini (otomatis memakai earlyBirdPrice bila masih dalam masa early bird). */
  price: number;
  /** Harga normal setelah masa early bird berakhir. */
  regularPrice: number;
  earlyBirdPrice: number | null;
  earlyBirdUntil: string | null;
  earlyBirdActive: boolean;
  grantsNewPackages: boolean;
  packageIds: Set<string>;
  packageTitles: string[];
  /** Tryout Akbar (belum berakhir) yang otomatis diikuti pembeli. */
  events: BundleEvent[];
}

/** Hitung harga aktif bundel berdasarkan jadwal early bird. */
export function resolveBundlePrice(
  regularPrice: number,
  earlyBirdPrice?: number | null,
  earlyBirdUntil?: string | null,
  nowMs: number = Date.now(),
): { price: number; earlyBirdActive: boolean } {
  const untilMs = earlyBirdUntil ? new Date(earlyBirdUntil).getTime() : NaN;
  const earlyBirdActive =
    earlyBirdPrice != null && earlyBirdPrice >= 1000 && Number.isFinite(untilMs) && nowMs <= untilMs;
  return {
    price: earlyBirdActive ? earlyBirdPrice : regularPrice,
    earlyBirdActive,
  };
}

function mapBundleRow(data: {
  id: string;
  title: string;
  description?: string | null;
  price: number;
  early_bird_price?: number | null;
  early_bird_until?: string | null;
  grants_new_packages?: boolean;
  bundle_packages: unknown;
  bundle_events: unknown;
}): PublicBundle {
  // package null = paket belum terbit (disembunyikan RLS).
  const items = (data.bundle_packages ?? []) as { package_id: string; package: { title: string } | null }[];
  const earlyBirdPrice = data.early_bird_price ?? null;
  const earlyBirdUntil = data.early_bird_until ?? null;
  const { price, earlyBirdActive } = resolveBundlePrice(data.price, earlyBirdPrice, earlyBirdUntil);
  return {
    id: data.id,
    title: data.title,
    description: data.description ?? "",
    price,
    regularPrice: data.price,
    earlyBirdPrice,
    earlyBirdUntil,
    earlyBirdActive,
    grantsNewPackages: Boolean(data.grants_new_packages),
    packageIds: new Set(items.map((b) => b.package_id)),
    packageTitles: items
      .flatMap((b) => b.package?.title ?? [])
      .sort((a, b) => a.localeCompare(b, "id", { numeric: true })),
    events: openBundleEvents(data.bundle_events),
  };
}

/** Harga & isi bundel (null bila bundel dinonaktifkan). */
export async function getBundle(supabase: Client, id: string = BUNDLE_ID) {
  const { data } = await supabase
    .from("bundles")
    .select(`id, title, description, price, early_bird_price, early_bird_until, grants_new_packages, bundle_packages(package_id, package:packages(title)), ${BUNDLE_EVENTS}`)
    .eq("id", id)
    .maybeSingle();
  if (!data) return null;
  return mapBundleRow(data);
}

/** Semua bundel aktif untuk halaman publik, diurutkan dari yang paling lama/utama. */
export async function listActiveBundles(supabase: Client): Promise<PublicBundle[]> {
  const { data } = await supabase
    .from("bundles")
    .select(`id, title, description, price, early_bird_price, early_bird_until, grants_new_packages, bundle_packages(package_id, package:packages(title)), ${BUNDLE_EVENTS}`)
    .eq("is_active", true)
    .order("created_at", { ascending: true });
  return (data ?? []).map(mapBundleRow);
}
