"use server";

import { refresh, updateTag } from "next/cache";
import { fail, forbidden, getAdminClient, str } from "@/lib/admin/server";
import type { ActionResult } from "@/lib/admin/types";
import { SEO_TAG } from "@/lib/seo-settings";

const TOKEN = /^[A-Za-z0-9_+=/.-]{1,200}$/;

/** Admin boleh menempel tag <meta ... content="xxx"> utuh; ambil isi content-nya saja. */
function token(raw: string): string | null {
  const v = (raw.match(/content\s*=\s*["']([^"']*)["']/i)?.[1] ?? raw).trim();
  return v === "" || TOKEN.test(v) ? v : null;
}

/** Simpan kode verifikasi webmaster, ID analytics, dan judul/deskripsi default situs. */
export async function saveSeoSettings(formData: FormData): Promise<ActionResult> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();

  const google = token(str(formData, "google"));
  const bing = token(str(formData, "bing"));
  const yandex = token(str(formData, "yandex"));
  if (google === null) return fail("Kode verifikasi Google tidak valid.");
  // Terima nama file saja, atau URL lengkapnya; ambil bagian googleXXXX.html.
  const htmlRaw = str(formData, "google_html_file").toLowerCase();
  const htmlFile = htmlRaw.match(/google[a-z0-9]{1,64}\.html/)?.[0] ?? "";
  if (htmlRaw && !htmlFile) return fail("Nama file verifikasi Google harus berformat googleXXXX.html.");
  if (bing === null) return fail("Kode verifikasi Bing tidak valid.");
  // Terima kodenya saja, atau isi BingSiteAuth.xml utuh; ambil isi <user>.
  const bingRaw = str(formData, "bing_xml_user");
  const bingUser = (bingRaw.match(/<user>\s*([^<]*?)\s*<\/user>/i)?.[1] ?? bingRaw).toUpperCase();
  if (bingUser && !/^[A-Z0-9]{1,64}$/.test(bingUser)) return fail("Kode file BingSiteAuth.xml tidak valid.");
  if (yandex === null) return fail("Kode verifikasi Yandex tidak valid.");

  const ga = str(formData, "ga_id").toUpperCase();
  const gtm = str(formData, "gtm_id").toUpperCase();
  if (ga && !/^G-[A-Z0-9]{4,20}$/.test(ga)) return fail("ID Google Analytics harus berformat G-XXXXXXX.");
  if (gtm && !/^GTM-[A-Z0-9]{4,12}$/.test(gtm)) return fail("ID Tag Manager harus berformat GTM-XXXXXXX.");

  const title = str(formData, "title");
  const description = str(formData, "description");
  if (title.length > 120) return fail("Judul maksimal 120 karakter.");
  if (description.length > 300) return fail("Deskripsi maksimal 300 karakter.");

  const { error } = await admin.supabase.rpc("admin_save_seo_settings", {
    p_google_verification: google,
    p_google_html_file: htmlFile,
    p_bing_verification: bing,
    p_bing_xml_user: bingUser,
    p_yandex_verification: yandex,
    p_ga_id: ga,
    p_gtm_id: gtm,
    p_title: title,
    p_description: description,
  });
  if (error) return fail(error);
  updateTag(SEO_TAG);
  refresh();
  return { ok: true, message: "Pengaturan SEO disimpan." };
}
