"use server";

import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { rpcErrorCode } from "@/lib/errors";
import { TO_AKBAR_ID } from "@/lib/events";
import { createClient } from "@/lib/supabase/server";

/** Daftar Tryout Akbar (klaim kursi dari kuota). */
export async function registerToAkbar() {
  if (!(await getSessionUser())) redirect(`/login?next=${encodeURIComponent("/toakbar")}`);
  const supabase = await createClient();
  const { error } = await supabase.rpc("register_event", { p_event_id: TO_AKBAR_ID });
  if (error) redirect(`/toakbar?error=${rpcErrorCode(error) ?? "UNKNOWN"}`);
  redirect("/toakbar?daftar=ok");
}
