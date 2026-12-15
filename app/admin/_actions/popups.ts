"use server";

import { refresh, updateTag } from "next/cache";
import { z } from "zod";
import { fail, forbidden, getAdminClient } from "@/lib/admin/server";
import type { ActionResult } from "@/lib/admin/types";
import { fromWibInput } from "@/lib/events";
import { POPUPS_TAG } from "@/lib/popups";

const uuid = z.uuid();
const wib = z.object({ date: z.string(), time: z.string() });

const popupSchema = z.object({
  title: z.string().trim().min(3, "Judul minimal 3 karakter.").max(150, "Judul maksimal 150 karakter."),
  image_url: z.string().trim().regex(/^(\/[^/\\]|https?:\/\/)\S+$/, "Unggah gambar poster terlebih dahulu."),
  link_url: z
    .string()
    .trim()
    .regex(/^$|^\/$|^(\/[^/\\]|https?:\/\/)\S*$/, "Tautan harus diawali / (halaman di situs ini) atau https://."),
  cta_label: z.string().trim().max(40, "Teks tombol maksimal 40 karakter."),
  start: wib,
  end: wib,
  is_active: z.boolean(),
});

export async function savePopup(id: string | null, input: unknown): Promise<ActionResult> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();
  if (id !== null && !uuid.safeParse(id).success) return fail("Pop up tidak ditemukan.");
  const parsed = popupSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues.map((i) => i.message).join(" "));
  const { start, end, ...v } = parsed.data;

  // Tanggal kosong = tanpa batas. Jam kosong = awal/akhir hari.
  const startsAt = start.date ? fromWibInput(start.date, start.time || "00:00") : null;
  const endsAt = end.date ? fromWibInput(end.date, end.time || "23:59") : null;
  if ((start.date && !startsAt) || (end.date && !endsAt)) return fail("Tanggal atau jam tayang tidak valid.");
  if ((!start.date && start.time) || (!end.date && end.time)) return fail("Isi tanggalnya juga, bukan hanya jam.");
  if (startsAt && endsAt && endsAt <= startsAt) return fail("Waktu selesai harus setelah waktu mulai.");

  const row = { ...v, link_url: v.link_url || null, cta_label: v.cta_label || null, starts_at: startsAt, ends_at: endsAt };
  const { error } = id
    ? await admin.supabase.from("popups").update(row).eq("id", id).select("id").single()
    : await admin.supabase.from("popups").insert(row);
  if (error) return fail(error);
  updateTag(POPUPS_TAG);
  return { ok: true, redirectTo: "/admin/popup?saved=1" };
}

export async function setPopupActive(id: string, active: boolean): Promise<ActionResult> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();
  const { error } = await admin.supabase.from("popups").update({ is_active: active }).eq("id", id);
  if (error) return fail(error);
  updateTag(POPUPS_TAG);
  refresh();
  return { ok: true };
}

export async function deletePopup(id: string): Promise<ActionResult> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();
  const { error } = await admin.supabase.from("popups").delete().eq("id", id);
  if (error) return fail(error);
  updateTag(POPUPS_TAG);
  refresh();
  return { ok: true };
}
