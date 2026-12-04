import { syncPendingOrders } from "@/lib/mayar";

// Webhook Mayar (Integration → Webhook). Isinya tidak bertanda tangan, jadi hanya dipakai sebagai
// pemicu: status order pending dicek ulang langsung ke API Mayar sebelum akses diberikan.
// shortcut: memeriksa ≤10 order pending terbaru per panggilan; cukup untuk volume kecil.
export async function POST(request: Request) {
  const { event } = ((await request.json().catch(() => ({}))) ?? {}) as { event?: string };
  // payment.reminder dll. tidak perlu memakan kuota API Mayar.
  if (event === "payment.received") await syncPendingOrders();
  return new Response("ok");
}
