// Artikel terbit untuk halaman publik /artikel. Di-cache; admin membatalkan lewat tag "articles".
import { createClient } from "@supabase/supabase-js";
import { cacheLife, cacheTag } from "next/cache";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/lib/env";

export const ARTICLES_TAG = "articles";

export interface PublicArticle {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  body: string;
  cover_url: string | null;
  published_at: string;
  updated_at: string;
}

const anon = () =>
  createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

// RLS hanya mengembalikan artikel dengan published_at <= now(); cache "hours" membatasi
// keterlambatan artikel terjadwal muncul.
export async function listArticles(): Promise<Omit<PublicArticle, "body">[]> {
  "use cache";
  cacheTag(ARTICLES_TAG);
  cacheLife("hours");
  const { data } = await anon()
    .from("articles")
    .select("id, slug, title, excerpt, cover_url, published_at, updated_at")
    .not("published_at", "is", null)
    .order("published_at", { ascending: false });
  return (data ?? []) as Omit<PublicArticle, "body">[];
}

export async function getArticle(slug: string): Promise<PublicArticle | null> {
  "use cache";
  cacheTag(ARTICLES_TAG);
  cacheLife("hours");
  const { data, error } = await anon()
    .from("articles")
    .select("id, slug, title, excerpt, body, cover_url, published_at, updated_at")
    .eq("slug", slug)
    .not("published_at", "is", null)
    .maybeSingle();
  if (error) throw new Error(`Gagal memuat artikel: ${error.message}`);
  return data as PublicArticle | null;
}

/** Ringkasan untuk meta description bila excerpt kosong: kalimat awal isi tanpa sintaks markdown. */
export function articleDescription(a: Pick<PublicArticle, "excerpt" | "body">): string {
  if (a.excerpt?.trim()) return a.excerpt.trim();
  const plain = a.body
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[#>*_`|-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return plain.length > 155 ? `${plain.slice(0, 152).trimEnd()}…` : plain;
}

export const formatArticleDate = (iso: string) =>
  new Intl.DateTimeFormat("id-ID", { dateStyle: "long", timeZone: "Asia/Jakarta" }).format(new Date(iso));
