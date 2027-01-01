"use server";

import { refresh, revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, forbidden, getAdminClient, str } from "@/lib/admin/server";
import type { ActionResult } from "@/lib/admin/types";

const UUID = z.uuid();

/** Simpan perubahan bundel atau buat bundel baru (bundleId = null). */
export async function saveBundle(bundleId: string | null, formData: FormData): Promise<ActionResult> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();
  if (bundleId !== null && !UUID.safeParse(bundleId).success) return fail("Bundel tidak ditemukan.");

  const title = str(formData, "title");
  if (!title) return fail("Nama bundel wajib diisi.");

  const description = str(formData, "description");
  const price = Number(str(formData, "price"));
  if (!Number.isInteger(price) || price < 1000) return fail("Harga minimal Rp1.000.");

  const ids = z.array(z.uuid()).safeParse(formData.getAll("package_id"));
  if (!ids.success) return fail("Pilihan paket tidak valid.");

  const eventIds = z.array(z.string().max(100)).safeParse(formData.getAll("event_id"));
  if (!eventIds.success) return fail("Pilihan Tryout Akbar tidak valid.");

  const isActive = formData.get("is_active") === "on";
  const grantsNew = formData.get("grants_new_packages") === "on";

  const { error } = await admin.supabase.rpc("admin_save_bundle", {
    p_bundle_id: bundleId,
    p_title: title,
    p_description: description,
    p_price: price,
    p_package_ids: ids.data,
    p_is_active: isActive,
    p_grants_new_packages: grantsNew,
    p_event_ids: eventIds.data,
  });
  if (error) return fail(error);
  revalidatePath("/");
  refresh();
  return { ok: true, message: bundleId ? "Paket bundel disimpan." : "Bundel baru ditambahkan." };
}

/** Hapus bundel (atau nonaktifkan otomatis jika sudah ada riwayat transaksi). */
export async function deleteBundle(bundleId: string): Promise<ActionResult> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();
  if (!UUID.safeParse(bundleId).success) return fail("Bundel tidak ditemukan.");

  const { data, error } = await admin.supabase.rpc("admin_delete_bundle", { p_bundle_id: bundleId });
  if (error) return fail(error);
  revalidatePath("/");
  refresh();
  return {
    ok: true,
    message:
      data === "archived"
        ? "Bundel memiliki riwayat transaksi sehingga dinonaktifkan dan dihilangkan dari beranda."
        : "Paket bundel dihapus.",
  };
}
