"use server";

import { refresh, revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { fail, forbidden, getAdminClient } from "@/lib/admin/server";
import { SLUG_PATTERN } from "@/lib/admin/slug";
import type { ActionResult } from "@/lib/admin/types";
import { ARTICLES_TAG } from "@/lib/public-articles";
import { PACKAGES_TAG } from "@/lib/public-packages";

const articleSchema = z.object({
  title: z
    .string()
    .trim()
    .min(5, "Judul minimal 5 karakter.")
    .max(150, "Judul maksimal 150 karakter."),
  slug: z
    .string()
    .trim()
    .regex(SLUG_PATTERN, "Slug hanya huruf kecil, angka, dan tanda hubung.")
    .max(100),
  excerpt: z.string().trim().max(300, "Ringkasan maksimal 300 karakter."),
  // URL lengkap, atau path di situs ini seperti /images/artikel/x.jpg.
  cover_url: z.union([
    z.literal(""),
    z.url("URL gambar sampul tidak valid."),
    z.string().regex(/^\/(?!\/)\S+$/, "URL gambar sampul tidak valid."),
  ]),
  body: z.string().trim().min(50, "Isi artikel minimal 50 karakter."),
  publish: z.boolean(),
});

export async function saveArticle(
  id: string | null,
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();
  if (id !== null && !z.uuid().safeParse(id).success)
    return fail("Artikel tidak ditemukan.");
  const parsed = articleSchema.safeParse(input);
  if (!parsed.success)
    return fail(parsed.error.issues.map((i) => i.message).join(" "));
  const { publish, ...v } = parsed.data;

  // Tanggal terbit dipertahankan saat artikel yang sudah terbit diubah.
  let publishedAt: string | null = null;
  if (publish) {
    const { data: prev } = id
      ? await admin.supabase
          .from("articles")
          .select("published_at")
          .eq("id", id)
          .maybeSingle()
      : { data: null };
    publishedAt =
      (prev?.published_at as string | null) ?? new Date().toISOString();
  }
  const row = {
    ...v,
    excerpt: v.excerpt || null,
    cover_url: v.cover_url || null,
    published_at: publishedAt,
  };

  const { data, error } = id
    ? await admin.supabase
        .from("articles")
        .update(row)
        .eq("id", id)
        .select("id")
        .single()
    : await admin.supabase.from("articles").insert(row).select("id").single();
  if (error) return fail(error);
  revalidateTag(ARTICLES_TAG, "max");

  if (!id)
    return {
      ok: true,
      redirectTo: `/admin/artikel/${data.id as string}?created=1`,
    };
  refresh();
  return {
    ok: true,
    message: publish ? "Artikel tersimpan dan terbit." : "Draf tersimpan.",
    data: { id },
  };
}

export async function deleteArticle(id: string): Promise<ActionResult> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();
  const { error } = await admin.supabase.from("articles").delete().eq("id", id);
  if (error) return fail(error);
  revalidateTag(ARTICLES_TAG, "max");
  return { ok: true, redirectTo: "/admin/artikel?deleted=1" };
}

/** Muat ulang cache halaman publik (/artikel, /tryout, sitemap), mis. setelah data diubah langsung di database. */
export async function refreshPublicPages(): Promise<void> {
  if (!(await getAdminClient())) return;
  revalidateTag(ARTICLES_TAG, "max");
  revalidateTag(PACKAGES_TAG, "max");
  redirect("/admin/artikel?refreshed=1");
}
