// Utilitas server untuk panel admin (Server Component & Server Action).
import { getSessionUser, type SessionUser } from "@/lib/auth";
import { dbErrorMessage, messageForCode } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult } from "./types";

/**
 * Klien Supabase atas nama admin yang sedang login, atau null bila bukan admin.
 * Server Action bisa dipanggil langsung lewat POST, jadi setiap action wajib memanggil ini.
 * (Database tetap memeriksa ulang lewat RLS & is_admin() di setiap RPC.)
 */
export async function getAdminClient(): Promise<{
  supabase: Awaited<ReturnType<typeof createClient>>;
  user: SessionUser;
} | null> {
  const user = await getSessionUser();
  if (!user || user.role !== "admin" || user.aal !== "aal2") return null;
  return { supabase: await createClient(), user };
}

export const forbidden = (): ActionResult<never> => ({ ok: false, error: messageForCode("FORBIDDEN") });

export const fail = (error: Parameters<typeof dbErrorMessage>[0] | string): ActionResult<never> => ({
  ok: false,
  error: typeof error === "string" ? error : dbErrorMessage(error),
});

/** Ambil string dari FormData (kosong → ""). */
export function str(fd: FormData, key: string): string {
  const v = fd.get(key);
  return typeof v === "string" ? v.trim() : "";
}
