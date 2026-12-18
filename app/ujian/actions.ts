"use server";

import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { rpcErrorCode } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function safeBack(returnTo: string) {
  return returnTo.startsWith("/") && !returnTo.startsWith("//") ? returnTo : "/dashboard";
}

/** Arahkan peserta ke form persiapan sebelum timer tryout dimulai (atau lanjutkan percobaan aktif). */
export async function startExam(packageId: string, returnTo = "/dashboard") {
  const back = safeBack(returnTo);
  const user = await getSessionUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(back)}`);
  if (!UUID.test(packageId)) redirect(back);

  const supabase = await createClient();
  const [{ data: open }, { data: pkg }] = await Promise.all([
    supabase
      .from("attempts")
      .select("id")
      .eq("user_id", user.id)
      .eq("package_id", packageId)
      .eq("status", "in_progress")
      .gt("deadline_at", new Date().toISOString())
      .maybeSingle(),
    supabase.from("packages").select("is_practice").eq("id", packageId).maybeSingle(),
  ]);

  if (open?.id) redirect(`/ujian/${open.id}`);

  if (pkg?.is_practice) {
    const { data, error } = await supabase.rpc("start_attempt", { p_package_id: packageId });
    if (error) redirect(`${back}${back.includes("?") ? "&" : "?"}error=${rpcErrorCode(error) ?? "UNKNOWN"}`);
    redirect(`/ujian/${data as string}`);
  }

  redirect(`/ujian/persiapan/${packageId}?back=${encodeURIComponent(back)}`);
}

/** Simpan data persiapan (nama lengkap, formasi, ekspektasi skor), mulai timer, dan masuk ke tryout. */
export async function confirmAndStartExam(packageId: string, returnTo: string, formData: FormData) {
  const back = safeBack(returnTo);
  const prepUrl = `/ujian/persiapan/${packageId}?back=${encodeURIComponent(back)}`;
  const user = await getSessionUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(prepUrl)}`);
  if (!UUID.test(packageId)) redirect(back);

  const fullName = String(formData.get("full_name") ?? "").trim();
  const formation = String(formData.get("formation") ?? "").trim();
  const expectedRaw = String(formData.get("expected_score") ?? "").trim();
  const expectedScore = Number.parseInt(expectedRaw, 10);

  if (!fullName || !formation || !Number.isInteger(expectedScore) || expectedScore < 1 || expectedScore > 550) {
    redirect(`${prepUrl}&error=INVALID_INPUT`);
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("start_attempt", {
    p_package_id: packageId,
    p_full_name: fullName,
    p_formation: formation,
    p_expected_score: expectedScore,
  });
  if (error) {
    redirect(`${prepUrl}&error=${rpcErrorCode(error) ?? "UNKNOWN"}`);
  }
  redirect(`/ujian/${data as string}`);
}
