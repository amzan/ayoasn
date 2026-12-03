"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { fail, forbidden, getAdminClient, str } from "@/lib/admin/server";
import type { ActionResult } from "@/lib/admin/types";

const uuid = z.uuid();

export async function setUserRole(userId: string, role: "user" | "admin"): Promise<ActionResult> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();
  if (userId === admin.user.id && role !== "admin") return fail("Anda tidak bisa mencabut peran admin Anda sendiri.");
  const { error } = await admin.supabase.rpc("admin_set_role", { p_user_id: userId, p_role: role });
  if (error) return fail(error);
  refresh();
  return { ok: true };
}

/** Aktivasi manual paket premium. expires_on (YYYY-MM-DD) berlaku sampai akhir hari itu WIB. */
export async function grantAccess(formData: FormData): Promise<ActionResult> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();

  const userId = str(formData, "user_id");
  const packageId = str(formData, "package_id");
  const expiresOn = str(formData, "expires_on");
  if (!uuid.safeParse(userId).success) return fail("Pengguna tidak valid.");
  if (!uuid.safeParse(packageId).success) return fail("Pilih paket.");
  if (expiresOn && !/^\d{4}-\d{2}-\d{2}$/.test(expiresOn)) return fail("Tanggal berakhir tidak valid.");

  const expiresAt = expiresOn ? new Date(`${expiresOn}T23:59:59+07:00`) : null;
  if (expiresAt && (Number.isNaN(expiresAt.getTime()) || expiresAt.getTime() < Date.now())) {
    return fail("Tanggal berakhir harus hari ini atau setelahnya.");
  }

  const { error } = await admin.supabase.rpc("admin_grant_access", {
    p_user_id: userId,
    p_package_id: packageId,
    p_expires_at: expiresAt?.toISOString() ?? null,
  });
  if (error) return fail(error);
  refresh();
  return { ok: true, message: "Akses diaktifkan." };
}

export async function revokeAccess(userId: string, packageId: string): Promise<ActionResult> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();
  const { error } = await admin.supabase.rpc("admin_revoke_access", { p_user_id: userId, p_package_id: packageId });
  if (error) return fail(error);
  refresh();
  return { ok: true };
}
