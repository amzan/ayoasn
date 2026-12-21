"use server";

import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { rpcErrorCode } from "@/lib/errors";
import { getLatestToAkbarId } from "@/lib/events";
import { createClient } from "@/lib/supabase/server";

/** Daftar Tryout Akbar untuk batch tertentu (klaim kursi dari kuota). */
export async function registerToAkbar(eventId?: string) {
  const targetPath = eventId ? `/toakbar?batch=${encodeURIComponent(eventId)}` : "/toakbar";
  if (!(await getSessionUser())) redirect(`/login?next=${encodeURIComponent(targetPath)}`);
  const supabase = await createClient();
  const id = eventId || (await getLatestToAkbarId(supabase));
  const { error } = await supabase.rpc("register_event", { p_event_id: id });
  if (error) redirect(`/toakbar?batch=${encodeURIComponent(id)}&error=${rpcErrorCode(error) ?? "UNKNOWN"}`);
  redirect(`/toakbar?batch=${encodeURIComponent(id)}&daftar=ok`);
}
