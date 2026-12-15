"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { fail, forbidden, getAdminClient, str } from "@/lib/admin/server";
import type { ActionResult } from "@/lib/admin/types";
import { BUNDLE_ID, HEMAT_BUNDLE_ID } from "@/lib/payments";

/** Simpan harga bundel dan tryout yang termasuk di dalamnya. */
export async function saveBundle(bundleId: string, formData: FormData): Promise<ActionResult> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();
  if (bundleId !== BUNDLE_ID && bundleId !== HEMAT_BUNDLE_ID) return fail("Bundel tidak ditemukan.");

  const price = Number(str(formData, "price"));
  if (!Number.isInteger(price) || price < 1000) return fail("Harga minimal Rp1.000.");
  const ids = z.array(z.uuid()).safeParse(formData.getAll("package_id"));
  if (!ids.success) return fail("Pilihan paket tidak valid.");

  const { error } = await admin.supabase.rpc("admin_save_bundle", {
    p_bundle_id: bundleId,
    p_price: price,
    p_package_ids: ids.data,
  });
  if (error) return fail(error);
  refresh();
  return { ok: true, message: "Paket bundel disimpan." };
}
