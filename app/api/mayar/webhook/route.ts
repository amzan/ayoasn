import { syncPendingOrders } from "@/lib/mayar";

// Webhook Mayar (Integration → Webhook). Isinya tidak bertanda tangan, jadi hanya dipakai sebagai
// pemicu: status order pending dicek ulang langsung ke API Mayar sebelum akses diberikan.
// shortcut: memeriksa ≤20 order pending terbaru per panggilan; cukup untuk volume kecil.
export async function POST() {
  await syncPendingOrders();
  return new Response("ok");
}
