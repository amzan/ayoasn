// Pengaturan tautan media sosial dari admin (app_settings), dipakai SiteFooter.
// Di-cache; admin membatalkan lewat tag "social-links".
import { createClient } from "@supabase/supabase-js";
import { cacheLife, cacheTag } from "next/cache";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/lib/env";

export const SOCIAL_TAG = "social-links";

export interface SocialLinks {
  social_whatsapp: string | null;
  social_instagram: string | null;
  social_facebook: string | null;
  social_threads: string | null;
}

const DEFAULTS: SocialLinks = {
  social_whatsapp: "https://whatsapp.com/channel/0029VbEF2mKLdQeUmUfR5A1C",
  social_instagram: "https://www.instagram.com/ayoasn.id",
  social_facebook: "https://www.facebook.com/profile.php?id=61576131020071",
  social_threads: "https://www.threads.com/@ayoasn.id",
};

export async function getSocialLinks(): Promise<SocialLinks> {
  "use cache";
  cacheTag(SOCIAL_TAG);
  cacheLife("max"); // dibatalkan updateTag(SOCIAL_TAG) saat admin menyimpan
  const { data, error } = await createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
    .from("app_settings")
    .select(Object.keys(DEFAULTS).join(", "))
    .maybeSingle();

  if (error || !data) return DEFAULTS;
  const row = data as Partial<SocialLinks>;
  return {
    social_whatsapp: row.social_whatsapp ?? null,
    social_instagram: row.social_instagram ?? null,
    social_facebook: row.social_facebook ?? null,
    social_threads: row.social_threads ?? null,
  };
}
