import { createClient } from "@supabase/supabase-js";
import { cacheLife, cacheTag } from "next/cache";
import { isSupabaseConfigured, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/lib/env";

export const FLASH_SALE_TAG = "flash-sale";

export interface FlashSaleSettings {
  active: boolean;
  title: string;
  discountPercent: number;
  startsAt: string | null;
  endsAt: string | null;
}

export interface ActiveFlashSale {
  title: string;
  discountPercent: number;
  endsAt: string;
}

/** Hitung harga setelah diskon flash sale (konsisten dengan pembulatan create_order di Postgres). */
export function applyFlashSale(price: number, discountPercent: number): number {
  if (discountPercent <= 0) return price;
  const cut = Math.floor((price * discountPercent + 50) / 100);
  return Math.max(1000, price - cut);
}

/** Baca pengaturan flash sale mentah dari app_settings. */
export async function getFlashSaleSettings(): Promise<FlashSaleSettings> {
  "use cache";
  cacheTag(FLASH_SALE_TAG);
  cacheLife("max");

  if (!isSupabaseConfigured) {
    return { active: false, title: "Flash Sale", discountPercent: 0, startsAt: null, endsAt: null };
  }

  const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data } = await supabase
    .from("app_settings")
    .select("flash_sale_active, flash_sale_title, flash_sale_discount_percent, flash_sale_starts_at, flash_sale_ends_at")
    .eq("id", true)
    .maybeSingle();

  return {
    active: Boolean(data?.flash_sale_active),
    title: data?.flash_sale_title || "Flash Sale",
    discountPercent: Number(data?.flash_sale_discount_percent ?? 0),
    startsAt: data?.flash_sale_starts_at ?? null,
    endsAt: data?.flash_sale_ends_at ?? null,
  };
}

/** Kembalikan flash sale yang sedang berjalan saat ini, atau null jika nonaktif/belum mulai/sudah berakhir. */
export function resolveActiveFlashSale(settings: FlashSaleSettings, nowMs: number = Date.now()): ActiveFlashSale | null {
  if (!settings.active || settings.discountPercent <= 0 || !settings.endsAt) return null;
  const endsMs = new Date(settings.endsAt).getTime();
  if (!Number.isFinite(endsMs) || nowMs >= endsMs) return null;
  if (settings.startsAt) {
    const startsMs = new Date(settings.startsAt).getTime();
    if (Number.isFinite(startsMs) && nowMs < startsMs) return null;
  }
  return {
    title: settings.title,
    discountPercent: settings.discountPercent,
    endsAt: settings.endsAt,
  };
}

/** Status flash sale untuk tampilan panel admin. */
export function getFlashSaleStatus(settings: FlashSaleSettings): "active" | "scheduled" | "ended" | "inactive" {
  if (!settings.active) return "inactive";
  const now = Date.now();
  if (resolveActiveFlashSale(settings, now)) return "active";
  if (settings.startsAt && now < new Date(settings.startsAt).getTime()) return "scheduled";
  return "ended";
}

/** Format ISO timestamp ke nilai `<input type="datetime-local">` dalam WIB (Asia/Jakarta). */
export function toWibInputValue(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const parts = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
  return parts.replace(" ", "T");
}
