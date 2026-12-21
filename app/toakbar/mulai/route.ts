import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getEventStatus, getLatestToAkbarId } from "@/lib/events";
import { createClient } from "@/lib/supabase/server";

// Location relatif: di balik proxy (Helipod) origin server adalah 0.0.0.0:3000, bukan domain publik.
function redirectTo(path: string) {
  return new NextResponse(null, { status: 307, headers: { Location: path } });
}

/**
 * Tautan langsung menuju simulasi soal Tryout Akbar.
 * - Belum login -> /login?next=/toakbar/mulai
 * - Sudah punya percobaan berjalan -> /ujian/[attemptId]
 * - Sudah selesai -> /hasil/[attemptId]
 * - Terdaftar & acara dibuka -> /ujian/persiapan/[packageId]?back=/toakbar
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const requestedBatch = searchParams.get("batch")?.trim() || null;
  const selfPath = requestedBatch ? `/toakbar/mulai?batch=${encodeURIComponent(requestedBatch)}` : "/toakbar/mulai";

  const user = await getSessionUser();
  if (!user) {
    return redirectTo(`/login?next=${encodeURIComponent(selfPath)}`);
  }

  const supabase = await createClient();
  const eventId = requestedBatch || (await getLatestToAkbarId(supabase));
  const backPath = `/toakbar?batch=${encodeURIComponent(eventId)}`;
  const ev = await getEventStatus(supabase, eventId);
  if (!ev || !ev.me) {
    return redirectTo(backPath);
  }

  if (!ev.me.registered) {
    return redirectTo(`${backPath}&error=EVENT_NOT_REGISTERED`);
  }

  if (ev.me.attempt_id) {
    if (ev.me.attempt_status === "in_progress") {
      return redirectTo(`/ujian/${ev.me.attempt_id}`);
    }
    return redirectTo(`/hasil/${ev.me.attempt_id}`);
  }

  if (ev.phase === "upcoming") {
    return redirectTo(`${backPath}&error=EVENT_NOT_OPEN`);
  }
  if (ev.phase === "ended") {
    return redirectTo(`${backPath}&error=EVENT_CLOSED`);
  }
  if (!ev.package_id) {
    return redirectTo(backPath);
  }

  return redirectTo(`/ujian/persiapan/${ev.package_id}?back=${encodeURIComponent(backPath)}`);
}
