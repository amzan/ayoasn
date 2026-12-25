import { createBrowserClient } from "@supabase/ssr";
import { AUTH_COOKIE_OPTIONS, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/lib/env";

/** Klien Supabase untuk Client Component. */
export function createClient() {
  return createBrowserClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { cookieOptions: AUTH_COOKIE_OPTIONS });
}
