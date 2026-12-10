// Push notification ke perangkat admin (Web Push + VAPID). Hanya untuk kode server.
import { sendNotification, WebPushError } from "web-push";
import { rupiah } from "@/lib/payments";
import { adminDb } from "@/lib/supabase/admin";

export interface PushDevice {
  endpoint: string;
  p256dh: string;
  auth: string;
}

interface PushMessage {
  title: string;
  body: string;
  url: string;
}

/** Kunci publik untuk browser; null bila push belum dikonfigurasi. */
export const pushPublicKey = () =>
  process.env.SUPABASE_SECRET_KEY && process.env.VAPID_PRIVATE_KEY ? process.env.VAPID_PUBLIC_KEY || null : null;

/** Kirim ke satu perangkat; false bila gagal. Perangkat yang sudah berhenti berlangganan dihapus. */
export async function sendPush(device: PushDevice, message: PushMessage): Promise<boolean> {
  try {
    await sendNotification(
      { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
      JSON.stringify(message),
      {
        vapidDetails: {
          subject: "https://ayoasn.com",
          publicKey: process.env.VAPID_PUBLIC_KEY ?? "",
          privateKey: process.env.VAPID_PRIVATE_KEY ?? "",
        },
        TTL: 86_400,
        urgency: "high",
        timeout: 10_000,
      },
    );
    return true;
  } catch (err) {
    if (err instanceof WebPushError && (err.statusCode === 404 || err.statusCode === 410)) {
      await adminDb().from("push_subscriptions").delete().eq("endpoint", device.endpoint);
    } else {
      console.error("Gagal mengirim push:", err instanceof Error ? err.message : err);
    }
    return false;
  }
}

/** Kabari semua perangkat admin bahwa order lunas; aman dipanggil berulang (satu push per order). */
export async function pushPaidOrder(orderId: string) {
  if (!pushPublicKey()) return;
  const { data, error } = await adminDb().rpc("claim_paid_order_push", { p_order_id: orderId });
  if (error) return console.error("Gagal menyiapkan push order:", orderId, error.message);
  const order = data as { amount: number; buyer: string | null; item: string | null; devices: PushDevice[] } | null;
  if (!order) return;
  const message = {
    title: `Pembayaran masuk ${rupiah(order.amount)}`,
    body: `${order.buyer || "Seorang peserta"} membeli ${order.item ?? "paket tryout"}`,
    url: "/admin/transaksi",
  };
  await Promise.all(order.devices.map((d) => sendPush(d, message)));
}
