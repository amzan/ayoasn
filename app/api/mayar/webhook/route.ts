import { after } from "next/server";
import { syncPendingOrders } from "@/lib/mayar";
import { createWebhookQueue, readSmallJson } from "@/lib/webhook-queue";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_BODY_BYTES = 64 * 1024;

const enqueue = createWebhookQueue(syncPendingOrders);

// Webhook Mayar (Integration → Webhook). Isinya tidak bertanda tangan, jadi hanya dipakai sebagai
// pemicu: status order dicek ulang langsung ke API Mayar sebelum akses diberikan.
export async function POST(request: Request) {
  const { event, data } = ((await readSmallJson(request, MAX_BODY_BYTES)) ?? {}) as {
    event?: string;
    data?: Record<string, unknown> | null;
  };
  // payment.reminder dll. tidak perlu memakan kuota API Mayar.
  if (event === "payment.received") {
    // Dokumen Mayar tidak memastikan kolom mana yang berisi id payment request: cocokkan semuanya.
    const mayarIds = [data?.id, data?.productId, data?.paymentLinkId, data?.transactionId].filter(
      (v): v is string => typeof v === "string" && UUID.test(v),
    );
    const job = enqueue(mayarIds);
    if (job) after(job);
  }
  return new Response("ok");
}
