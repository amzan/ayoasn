"use server";

import { refresh, updateTag } from "next/cache";
import { fail, forbidden, getAdminClient, str } from "@/lib/admin/server";
import type { ActionResult } from "@/lib/admin/types";
import { PET_TAG } from "@/lib/pet-settings";

/** Simpan status tampil/sembunyi dan daftar dialog Pet Yoko di beranda. */
export async function savePetSettings(formData: FormData): Promise<ActionResult> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();

  const enabled = formData.get("enabled") === "on";
  const raw = str(formData, "dialogs");
  const dialogs = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (dialogs.length === 0) {
    return fail("Isi minimal satu kalimat dialog untuk Yoko.");
  }
  if (dialogs.length > 12) {
    return fail("Maksimal 12 kalimat dialog.");
  }
  if (dialogs.some((d) => d.length > 160)) {
    return fail("Setiap baris dialog maksimal 160 karakter.");
  }

  const { error } = await admin.supabase.rpc("admin_save_pet_settings", {
    p_enabled: enabled,
    p_dialogs: dialogs,
  });
  if (error) return fail(error);

  updateTag(PET_TAG);
  refresh();
  return {
    ok: true,
    message: enabled ? "Pengaturan Pet Yoko disimpan dan tampil di beranda." : "Pet Yoko disembunyikan dari beranda.",
  };
}
