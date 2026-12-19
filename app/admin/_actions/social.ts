"use server";

import { refresh, updateTag } from "next/cache";
import { fail, forbidden, getAdminClient, str } from "@/lib/admin/server";
import type { ActionResult } from "@/lib/admin/types";
import { SOCIAL_TAG } from "@/lib/social-links";

function validHttpsUrl(raw: string): string | null {
  const v = raw.trim();
  if (!v) return "";
  try {
    const u = new URL(v);
    return u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Simpan tautan media sosial yang tampil di footer publik. */
export async function saveSocialLinks(formData: FormData): Promise<ActionResult> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();

  const whatsapp = validHttpsUrl(str(formData, "whatsapp"));
  const instagram = validHttpsUrl(str(formData, "instagram"));
  const facebook = validHttpsUrl(str(formData, "facebook"));
  const threads = validHttpsUrl(str(formData, "threads"));

  if (whatsapp === null) return fail("URL WhatsApp harus diawali https:// dan valid.");
  if (instagram === null) return fail("URL Instagram harus diawali https:// dan valid.");
  if (facebook === null) return fail("URL Facebook harus diawali https:// dan valid.");
  if (threads === null) return fail("URL Threads harus diawali https:// dan valid.");

  const { error } = await admin.supabase.rpc("admin_save_social_links", {
    p_whatsapp: whatsapp,
    p_instagram: instagram,
    p_facebook: facebook,
    p_threads: threads,
  });
  if (error) return fail(error);

  updateTag(SOCIAL_TAG);
  refresh();
  return { ok: true, message: "Tautan media sosial disimpan." };
}
