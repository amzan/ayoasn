// Query baca untuk halaman admin (dipanggil setelah requireAdmin()).
import type { createClient } from "@/lib/supabase/server";
import type { TopicOption } from "@/components/admin/QuestionForm";

type Client = Awaited<ReturnType<typeof createClient>>;

/** Escape karakter wildcard ILIKE dari input pengguna. */
export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (c) => `\\${c}`);
}

export async function listTopics(supabase: Client): Promise<TopicOption[]> {
  const { data } = await supabase.from("topics").select("id, subtest, name").order("name");
  return (data ?? []) as TopicOption[];
}

export async function listPackagesBrief(supabase: Client): Promise<{ id: string; title: string; is_premium: boolean }[]> {
  const { data } = await supabase.from("packages").select("id, title, is_premium").order("created_at", { ascending: false });
  return (data ?? []) as { id: string; title: string; is_premium: boolean }[];
}

/** Ambil satu nilai string dari searchParams. */
export function param(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
}

export function pageParam(value: string | string[] | undefined): number {
  const n = Number(param(value));
  return Number.isInteger(n) && n > 0 ? n : 1;
}
