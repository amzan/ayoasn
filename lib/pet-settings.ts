import { createClient } from "@supabase/supabase-js";
import { cacheLife, cacheTag } from "next/cache";
import { isSupabaseConfigured, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/lib/env";

export const PET_TAG = "pet-settings";

export const DEFAULT_PET_DIALOGS = [
  "Salam pejuang CPNS, perkenalkan aku Yoko",
  "Sudah siap dengan CPNS 2027?",
];

export interface PetSettings {
  enabled: boolean;
  dialogs: string[];
}

/** Baca pengaturan Pet Yoko dari app_settings (di-cache; dibatalkan lewat PET_TAG). */
export async function getPetSettings(): Promise<PetSettings> {
  "use cache";
  cacheTag(PET_TAG);
  cacheLife("max");

  if (!isSupabaseConfigured) {
    return { enabled: true, dialogs: DEFAULT_PET_DIALOGS };
  }

  const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data } = await supabase
    .from("app_settings")
    .select("pet_enabled, pet_dialogs")
    .eq("id", true)
    .maybeSingle();

  const rawDialogs = Array.isArray(data?.pet_dialogs)
    ? data.pet_dialogs.filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    : [];

  return {
    enabled: data?.pet_enabled ?? true,
    dialogs: rawDialogs.length > 0 ? rawDialogs : DEFAULT_PET_DIALOGS,
  };
}
