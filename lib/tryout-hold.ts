import { createClient } from "@supabase/supabase-js";
import { cacheLife, cacheTag } from "next/cache";
import { isSupabaseConfigured, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/lib/env";

export const TRYOUT_HOLD_TAG = "tryout-hold";

/** Status global apakah semua paket tryout sedang ditahan sementara oleh admin. */
export async function isTryoutOnHold(): Promise<boolean> {
  "use cache";
  cacheTag(TRYOUT_HOLD_TAG);
  cacheLife("max");

  if (!isSupabaseConfigured) return false;

  const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data } = await supabase.from("app_settings").select("tryout_hold").eq("id", true).maybeSingle();
  return Boolean(data?.tryout_hold);
}
