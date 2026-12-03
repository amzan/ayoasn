"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { SUBTESTS } from "@/lib/admin/question-input";
import { fail, forbidden, getAdminClient, str } from "@/lib/admin/server";
import { slugify, SLUG_PATTERN } from "@/lib/admin/slug";
import type { ActionResult } from "@/lib/admin/types";

// ---------- Kategori ----------
const categorySchema = z.object({
  name: z.string().trim().min(2, "Nama kategori minimal 2 karakter.").max(80),
  slug: z.string().regex(SLUG_PATTERN, "Slug hanya boleh huruf kecil, angka, dan tanda hubung."),
  description: z.string().trim().max(500).transform((v) => v || null),
  sort_order: z.coerce.number().int().min(-9999).max(9999),
  is_active: z.boolean(),
});

export async function saveCategory(formData: FormData): Promise<ActionResult> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();

  const id = str(formData, "id");
  const parsed = categorySchema.safeParse({
    name: str(formData, "name"),
    slug: str(formData, "slug").toLowerCase() || slugify(str(formData, "name")),
    description: str(formData, "description"),
    sort_order: str(formData, "sort_order") || "0",
    is_active: formData.get("is_active") === "on",
  });
  if (!parsed.success) return fail(parsed.error.issues[0].message);

  const { error } = id
    ? await admin.supabase.from("categories").update(parsed.data).eq("id", id)
    : await admin.supabase.from("categories").insert(parsed.data);
  if (error) return fail(error.code === "23505" ? "Slug kategori sudah dipakai." : error);

  refresh();
  return { ok: true, message: id ? "Kategori diperbarui." : "Kategori ditambahkan." };
}

export async function deleteCategory(id: string): Promise<ActionResult> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();
  const { error } = await admin.supabase.from("categories").delete().eq("id", id);
  if (error) {
    return fail(error.code === "23503" ? "Kategori masih dipakai oleh paket. Pindahkan atau hapus paketnya dulu." : error);
  }
  refresh();
  return { ok: true };
}

// ---------- Sub-materi ----------
const topicSchema = z.object({
  subtest: z.enum(SUBTESTS, "Pilih subtes."),
  name: z.string().trim().min(2, "Nama sub-materi minimal 2 karakter.").max(80),
});

export async function createTopic(formData: FormData): Promise<ActionResult> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();
  const parsed = topicSchema.safeParse({ subtest: str(formData, "subtest"), name: str(formData, "name") });
  if (!parsed.success) return fail(parsed.error.issues[0].message);

  const { error } = await admin.supabase.from("topics").insert(parsed.data);
  if (error) return fail(error.code === "23505" ? "Sub-materi dengan nama itu sudah ada." : error);
  refresh();
  return { ok: true, message: "Sub-materi ditambahkan." };
}

export async function renameTopic(formData: FormData): Promise<ActionResult> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();
  const name = topicSchema.shape.name.safeParse(str(formData, "name"));
  if (!name.success) return fail(name.error.issues[0].message);

  const { error } = await admin.supabase.from("topics").update({ name: name.data }).eq("id", str(formData, "id"));
  if (error) return fail(error.code === "23505" ? "Sub-materi dengan nama itu sudah ada." : error);
  refresh();
  return { ok: true, message: "Tersimpan." };
}

export async function deleteTopic(id: string): Promise<ActionResult> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();
  // Soal yang memakai sub-materi ini tetap ada (topic_id menjadi kosong).
  const { error } = await admin.supabase.from("topics").delete().eq("id", id);
  if (error) return fail(error);
  refresh();
  return { ok: true };
}
