// Acara tryout (lihat migrasi 20261215000027_tryout_akbar.sql). Jadwal, kuota & diskon ada di tabel events.
import type { createClient } from "@/lib/supabase/server";

/** Tryout Akbar 2026 (halaman /toakbar). Paketnya: paket gratis ber-slug "tryout-akbar-2026". */
export const TO_AKBAR_ID = "toakbar-2026";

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

const WIB = "Asia/Jakarta";
/** "Sabtu, 19 Desember 2026" */
export const formatEventDate = (iso: string) =>
  new Date(iso).toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: WIB });
/** "15.00" */
export const formatEventTime = (iso: string) =>
  new Date(iso).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: WIB });
