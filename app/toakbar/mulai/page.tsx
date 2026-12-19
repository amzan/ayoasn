import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { getEventStatus, TO_AKBAR_ID } from "@/lib/events";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * Tautan langsung menuju simulasi soal Tryout Akbar.
 * - Belum login -> /login?next=/toakbar/mulai
 * - Sudah punya percobaan berjalan -> /ujian/[attemptId]
 * - Sudah selesai -> /hasil/[attemptId]
 * - Terdaftar & acara dibuka -> /ujian/persiapan/[packageId]?back=/toakbar
 */
export default async function ToAkbarMulaiPage() {
  const user = await getSessionUser();
  if (!user) {
    redirect(`/login?next=${encodeURIComponent("/toakbar/mulai")}`);
  }

  const supabase = await createClient();
  const ev = await getEventStatus(supabase, TO_AKBAR_ID);
  if (!ev || !ev.me) {
    redirect("/toakbar");
  }

  if (!ev.me.registered) {
    redirect("/toakbar?error=EVENT_NOT_REGISTERED");
  }

  if (ev.me.attempt_id) {
    if (ev.me.attempt_status === "in_progress") {
      redirect(`/ujian/${ev.me.attempt_id}`);
    }
    redirect(`/hasil/${ev.me.attempt_id}`);
  }

  if (ev.phase === "upcoming") {
    redirect("/toakbar?error=EVENT_NOT_OPEN");
  }
  if (ev.phase === "ended") {
    redirect("/toakbar?error=EVENT_CLOSED");
  }
  if (!ev.package_id) {
    redirect("/toakbar");
  }

  redirect(`/ujian/persiapan/${ev.package_id}?back=${encodeURIComponent("/toakbar")}`);
}
