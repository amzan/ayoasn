"use server";

import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { rpcErrorCode } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";

/** Mulai (atau lanjutkan) ujian; server menentukan soal, urutan, dan batas waktu. */
export async function startExam(packageId: string, returnTo = "/dashboard") {
  const back = returnTo.startsWith("/") && !returnTo.startsWith("//") ? returnTo : "/dashboard";
  if (!(await getSessionUser())) redirect(`/login?next=${encodeURIComponent(back)}`);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("start_attempt", { p_package_id: packageId });
  if (error) redirect(`${back}${back.includes("?") ? "&" : "?"}error=${rpcErrorCode(error) ?? "UNKNOWN"}`);
  redirect(`/ujian/${data as string}`);
}
