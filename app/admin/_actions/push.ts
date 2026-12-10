"use server";

import { z } from "zod";
import { fail, forbidden, getAdminClient } from "@/lib/admin/server";
import type { ActionResult } from "@/lib/admin/types";
import { pushPublicKey, sendPush } from "@/lib/push";

const deviceSchema = z.object({
  endpoint: z.url({ protocol: /^https$/ }).max(2000),
  p256dh: z.string().min(1).max(200),
  auth: z.string().min(1).max(100),
});

/** Daftarkan perangkat admin, lalu kirim satu push percobaan ke perangkat itu. */
export async function enablePush(input: unknown): Promise<ActionResult> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();
  const parsed = deviceSchema.safeParse(input);
  if (!parsed.success || !pushPublicKey()) return fail("Perangkat ini tidak bisa didaftarkan.");
  const d = parsed.data;
  const { error } = await admin.supabase.rpc("admin_save_push_subscription", {
    p_endpoint: d.endpoint,
    p_p256dh: d.p256dh,
    p_auth: d.auth,
  });
  if (error) return fail(error);
  const sent = await sendPush(d, {
    title: "Notifikasi transaksi aktif",
    body: "Perangkat ini akan dikabari setiap ada pembayaran yang lunas.",
    url: "/admin/transaksi",
  });
  return sent ? { ok: true } : fail("Perangkat terdaftar, tetapi notifikasi percobaan gagal dikirim.");
}

export async function disablePush(endpoint: string): Promise<ActionResult> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();
  const { error } = await admin.supabase.rpc("admin_delete_push_subscription", { p_endpoint: endpoint });
  return error ? fail(error) : { ok: true };
}
