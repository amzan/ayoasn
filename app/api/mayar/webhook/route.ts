import { syncPendingOrders } from "@/lib/mayar";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Webhook Mayar (Integration → Webhook). Isinya tidak bertanda tangan, jadi hanya dipakai sebagai
// pemicu: status order dicek ulang langsung ke API Mayar sebelum akses diberikan.
export async function POST(request: Request) {
  const { event, data } = ((await request.json().catch(() => null)) ?? {}) as {
    event?: string;
    data?: Record<string, unknown> | null;
  };
  // payment.reminder dll. tidak perlu memakan kuota API Mayar.
  if (event === "payment.received") {
    // Dokumen Mayar tidak memastikan kolom mana yang berisi id payment request: cocokkan semuanya.
    const mayarIds = [data?.id, data?.productId, data?.paymentLinkId, data?.transactionId].filter(
      (v): v is string => typeof v === "string" && UUID.test(v),
    );
    const matched = mayarIds.length > 0 ? await syncPendingOrders({ mayarIds }) : 0;
    // Tidak ada yang cocok: cek ≤10 order terbaru yang belum lunas.
    if (!matched) await syncPendingOrders();
  }
  return new Response("ok");
}
