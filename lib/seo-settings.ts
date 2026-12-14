// Pengaturan SEO dari admin (app_settings), dipakai root layout untuk <head>. Di-cache;
// admin membatalkan lewat tag "seo-settings".
import { createClient } from "@supabase/supabase-js";
import { cacheLife, cacheTag } from "next/cache";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/lib/env";

export const SEO_TAG = "seo-settings";

export interface SeoSettings {
  seo_google_verification: string | null;
  seo_google_html_file: string | null;
  seo_bing_verification: string | null;
  seo_bing_xml_user: string | null;
  seo_yandex_verification: string | null;
  seo_ga_id: string | null;
  seo_gtm_id: string | null;
  seo_title: string | null;
  seo_description: string | null;
}

const EMPTY: SeoSettings = {
  seo_google_verification: null,
  seo_google_html_file: null,
  seo_bing_verification: null,
  seo_bing_xml_user: null,
  seo_yandex_verification: null,
  seo_ga_id: null,
  seo_gtm_id: null,
  seo_title: null,
  seo_description: null,
};

export async function getSeoSettings(): Promise<SeoSettings> {
  "use cache";
  cacheTag(SEO_TAG);
  cacheLife("max"); // dibatalkan updateTag(SEO_TAG) saat admin menyimpan
  const { data } = await createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
    .from("app_settings")
    .select(Object.keys(EMPTY).join(", "))
    .maybeSingle();
  // Gagal baca (mis. migrasi belum dijalankan) → situs tetap jalan dengan default di kode.
  return { ...EMPTY, ...((data as Partial<SeoSettings> | null) ?? {}) };
}
