// Iklan pop up (tabel popups), dikelola admin di /admin/popup. Di-cache; admin membatalkan lewat tag "popups".
import { createClient } from "@supabase/supabase-js";
import { cacheLife, cacheTag } from "next/cache";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/lib/env";

export const POPUPS_TAG = "popups";

export interface Popup {
  id: string;
  title: string;
  image_url: string;
  link_url: string | null;
  cta_label: string | null;
  starts_at: string | null;
  ends_at: string | null;
}

export interface AdminPopup extends Popup {
  is_active: boolean;
}

/** Pop up aktif, terbaru dulu. Jadwalnya diperiksa di browser karena hasil ini di-cache. */
export async function getActivePopups(): Promise<Popup[]> {
  "use cache";
  cacheTag(POPUPS_TAG);
  cacheLife("hours");
  const { data } = await createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
    .from("popups")
    .select("id, title, image_url, link_url, cta_label, starts_at, ends_at")
    .eq("is_active", true)
    .order("created_at", { ascending: false });
  // Gagal baca (mis. migrasi belum dijalankan) → situs tetap jalan tanpa pop up.
  return (data ?? []) as Popup[];
}

export function popupStatus(p: AdminPopup): { label: string; tone: "slate" | "amber" | "green" } {
  const now = Date.now();
  if (!p.is_active) return { label: "Nonaktif", tone: "slate" };
  if (p.ends_at && Date.parse(p.ends_at) <= now) return { label: "Berakhir", tone: "slate" };
  if (p.starts_at && Date.parse(p.starts_at) > now) return { label: "Terjadwal", tone: "amber" };
  return { label: "Tayang", tone: "green" };
}
