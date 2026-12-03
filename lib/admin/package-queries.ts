import type { PassingPreset } from "@/components/admin/PackageForm";
import type { createClient } from "@/lib/supabase/server";

type Client = Awaited<ReturnType<typeof createClient>>;

export async function packageFormOptions(supabase: Client) {
  const [{ data: categories }, { data: presets }] = await Promise.all([
    supabase.from("categories").select("id, name").order("sort_order").order("name"),
    supabase.from("passing_presets").select("id, name, twk, tiu, tkp").order("name"),
  ]);
  return {
    categories: (categories ?? []) as { id: string; name: string }[],
    presets: (presets ?? []) as PassingPreset[],
  };
}
