// Hanya untuk kode server: memakai kunci rahasia yang melewati RLS.
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL } from "@/lib/env";

/** Klien Supabase service_role (tanpa sesi). */
export function adminDb() {
  return createClient(SUPABASE_URL, process.env.SUPABASE_SECRET_KEY ?? "", {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
