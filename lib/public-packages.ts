// Data katalog publik (tanpa sesi) untuk halaman SEO. Di-cache; admin membatalkan lewat tag "packages".
import { createClient } from "@supabase/supabase-js";
import { cacheLife, cacheTag } from "next/cache";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/lib/env";
import type { Difficulty, Subtest } from "@/lib/exam/types";

export const PACKAGES_TAG = "packages";

export interface PublicPackage {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  difficulty: Difficulty;
  duration_minutes: number;
  is_premium: boolean;
  price: number | null;
  updated_at: string;
  category: { name: string } | null;
  package_sections: { subtest: Subtest; sort_order: number; question_count: number; passing_grade: number }[];
}

const anon = () =>
  createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

export async function getPublishedPackage(slug: string): Promise<PublicPackage | null> {
  "use cache";
  cacheTag(PACKAGES_TAG);
  cacheLife("hours");
  const { data, error } = await anon()
    .from("packages")
    .select(
      "id, slug, title, description, difficulty, duration_minutes, is_premium, price, updated_at, " +
        "category:categories(name), package_sections(subtest, sort_order, question_count, passing_grade)",
    )
    .eq("slug", slug)
    .eq("is_published", true)
    .eq("is_practice", false)
    .eq("is_event", false)
    .maybeSingle();
  if (error) throw new Error(`Gagal memuat paket: ${error.message}`);
  if (!data) return null;
  const p = data as unknown as PublicPackage;
  p.package_sections.sort((a, b) => a.sort_order - b.sort_order);
  return p;
}

/** Untuk sitemap. Gagal (mis. Supabase belum dikonfigurasi) → daftar kosong. */
export async function listPublishedPackageSlugs(): Promise<{ slug: string; updated_at: string }[]> {
  "use cache";
  cacheTag(PACKAGES_TAG);
  cacheLife("hours");
  const { data } = await anon()
    .from("packages")
    .select("slug, updated_at")
    .eq("is_published", true)
    .eq("is_practice", false)
    .eq("is_event", false);
  return (data ?? []) as { slug: string; updated_at: string }[];
}

export const totalQuestions = (p: Pick<PublicPackage, "package_sections">) =>
  p.package_sections.reduce((n, s) => n + s.question_count, 0);

/** Deskripsi untuk meta & halaman bila admin tidak mengisi deskripsi. */
export function packageSummary(p: PublicPackage): string {
  const parts = p.package_sections.map((s) => `${s.subtest} ${s.question_count}`).join(", ");
  return `${p.title}: ${totalQuestions(p)} soal (${parts}) dalam ${p.duration_minutes} menit. Simulasi CAT SKD dengan nilai otomatis, pembahasan, dan peringkat.`;
}
