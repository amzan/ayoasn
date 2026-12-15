import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

export type UserRole = "user" | "admin";

export interface SessionUser {
  id: string;
  email: string | null;
  name: string;
  avatarUrl: string | null;
  role: UserRole;
  /** "aal2" bila sesi sudah lolos verifikasi dua langkah (TOTP). */
  aal: string;
}

/** Pengguna yang sedang login (diverifikasi lewat JWT claims) + profilnya. Di-cache per request. */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  if (!isSupabaseConfigured) return null;

  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (error || !claims?.sub) return null;

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("full_name, avatar_url, role")
    .eq("id", claims.sub)
    .maybeSingle();
  // Tetap jalan sebagai peserta (tanpa hak admin), tapi jangan sampai tak terlihat di log.
  if (profileError) console.error("Gagal membaca profil pengguna:", profileError.message);

  const email = typeof claims.email === "string" ? claims.email : null;
  return {
    id: claims.sub,
    email,
    name: profile?.full_name || email?.split("@")[0] || "Peserta",
    avatarUrl: profile?.avatar_url ?? null,
    role: (profile?.role as UserRole | undefined) ?? "user",
    aal: typeof claims.aal === "string" ? claims.aal : "aal1",
  };
});

/** Wajib login; jika belum, arahkan ke /login lalu kembali ke `next`. */
export async function requireUser(next: string): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(next)}`);
  return user;
}

/** Wajib admin; selain admin melihat 404 agar panel admin tidak terungkap. */
export async function requireAdmin(): Promise<SessionUser> {
  const user = await requireUser("/admin");
  if (user.role !== "admin") notFound();
  // Database (is_admin) juga menolak sesi tanpa verifikasi dua langkah.
  if (user.aal !== "aal2") redirect("/mfa");
  return user;
}

/** Hanya izinkan redirect ke path internal (cegah open redirect). */
export function safeNextPath(next: string | string[] | null | undefined, fallback = "/dashboard"): string {
  const value = Array.isArray(next) ? next[0] : next;
  if (!value?.startsWith("/")) return fallback;
  // Dinilai seperti browser: tab/baris baru dibuang dan garis miring terbalik dianggap "/",
  // sehingga "/<tab>/evil.com" pun terbaca sebagai situs luar.
  const base = "https://internal.invalid";
  const url = URL.canParse(value, base) ? new URL(value, base) : null;
  if (url?.origin !== base || url.pathname.startsWith("//")) return fallback;
  return url.pathname + url.search + url.hash;
}
