// Acara tryout (lihat migrasi 20261215000027_tryout_akbar.sql & 20261221000040_toakbar_batches.sql).
import { resolveBundlePrice } from "@/lib/payments";
import type { createClient } from "@/lib/supabase/server";

/** ID bawaan Batch #1 Tryout Akbar 2026. */
export const TO_AKBAR_ID = "toakbar-2026";

export interface EventBatch {
  id: string;
  batch_number: number;
  title: string;
  package_slug: string;
  starts_at: string;
  ends_at: string;
}

export interface EventStatus {
  id: string;
  title: string;
  starts_at: string;
  ends_at: string;
  /** Menurut jam server. */
  phase: "upcoming" | "open" | "ended";
  quota: number;
  registered: number;
  /** null bila paket acara belum dibuat/diterbitkan admin. */
  package_id: string | null;
  discount_percent: number;
  discount_until: string | null;
  /** null bila belum login. */
  me: {
    registered: boolean;
    attempt_id: string | null;
    attempt_status: "in_progress" | "submitted" | "expired" | null;
    /** Persen diskon yang sedang berlaku untuk peserta ini (0 bila belum/tidak berhak). */
    discount_percent: number;
  } | null;
}

type Client = Awaited<ReturnType<typeof createClient>>;

export async function getEventStatus(supabase: Client, id: string): Promise<EventStatus | null> {
  const { data, error } = await supabase.rpc("get_event_status", { p_event_id: id });
  if (error) throw new Error("Gagal memuat data acara.");
  return data as EventStatus | null;
}

export interface EventAccess {
  /** true = pendaftaran gratis ditutup, peserta harus membeli salah satu bundel. */
  bundleOnly: boolean;
  /** Semua bundel yang terhubung, termasuk yang sudah tidak dijual. */
  bundleIds: string[];
  /** Bundel yang masih dijual. */
  forSale: {
    id: string;
    title: string;
    price: number;
    regularPrice: number;
    earlyBirdPrice: number | null;
    earlyBirdUntil: string | null;
    earlyBirdActive: boolean;
    grantsNewPackages: boolean;
    /** Tryout di dalam bundel, tanpa paket acara. price null = tidak dijual satuan. */
    tryouts: { title: string; price: number | null }[];
  }[];
}

/** Syarat ikut acara (migrasi 20270101000062_toakbar_bundle_only.sql). */
export async function getEventAccess(supabase: Client, id: string): Promise<EventAccess> {
  const { data, error } = await supabase
    .from("events")
    .select(
      "bundle_only, bundle_events(bundle_id, bundle:bundles(id, title, price, early_bird_price, early_bird_until, is_active, grants_new_packages, " +
        "bundle_packages(package:packages(title, price, is_event, is_published))))",
    )
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error("Gagal memuat syarat acara.");
  // bundle null = bundel nonaktif (disembunyikan RLS dari peserta).
  const event = data as unknown as {
    bundle_only: boolean;
    bundle_events: {
      bundle_id: string;
      bundle: {
        id: string;
        title: string;
        price: number;
        early_bird_price: number | null;
        early_bird_until: string | null;
        is_active: boolean;
        grants_new_packages: boolean;
        bundle_packages: {
          package: { title: string; price: number | null; is_event: boolean; is_published: boolean } | null;
        }[];
      } | null;
    }[];
  } | null;
  const rows = event?.bundle_events ?? [];
  return {
    bundleOnly: Boolean(event?.bundle_only),
    bundleIds: rows.map((r) => r.bundle_id),
    forSale: rows
      .flatMap(({ bundle: b }) => {
        if (!b?.is_active) return [];
        const { price, earlyBirdActive } = resolveBundlePrice(b.price, b.early_bird_price, b.early_bird_until);
        return {
          id: b.id,
          title: b.title,
          price,
          regularPrice: b.price,
          earlyBirdPrice: b.early_bird_price,
          earlyBirdUntil: b.early_bird_until,
          earlyBirdActive,
          grantsNewPackages: b.grants_new_packages,
          tryouts: b.bundle_packages
            .flatMap(({ package: p }) => (p?.is_published && !p.is_event ? { title: p.title, price: p.price } : []))
            .sort((x, y) => x.title.localeCompare(y.title, "id", { numeric: true })),
        };
      })
      .sort((a, b) => a.price - b.price),
  };
}

/** Daftar seluruh batch Tryout Akbar (Batch #1, #2, dst.) urut dari Batch #1. */
export async function listToAkbarBatches(supabase: Client): Promise<EventBatch[]> {
  const { data } = await supabase
    .from("events")
    .select("id, batch_number, title, package_slug, starts_at, ends_at")
    .eq("series", "toakbar")
    .order("batch_number", { ascending: true });
  return (data ?? []) as EventBatch[];
}

/** ID batch Tryout Akbar terbaru (untuk beranda & halaman default /toakbar). */
export async function getLatestToAkbarId(supabase: Client): Promise<string> {
  const { data } = await supabase
    .from("events")
    .select("id")
    .eq("series", "toakbar")
    .order("batch_number", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data?.id as string | undefined) ?? TO_AKBAR_ID;
}

const WIB = "Asia/Jakarta";
/** "Sabtu, 19 Desember 2026" */
export const formatEventDate = (iso: string) =>
  new Date(iso).toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: WIB });
/** "15.00" */
export const formatEventTime = (iso: string) =>
  new Date(iso).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: WIB });

/** ISO → nilai input form dalam WIB: { date: "2026-12-19", time: "15:00" }. */
export function toWibInput(iso: string | null): { date: string; time: string } {
  if (!iso) return { date: "", time: "" };
  const d = new Date(iso);
  return {
    date: d.toLocaleDateString("en-CA", { timeZone: WIB }),
    time: d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: WIB }),
  };
}

/** Tanggal + jam WIB dari form → ISO (null bila tidak valid). */
export function fromWibInput(date: string, time: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const d = new Date(`${date}T${time}:00+07:00`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}
