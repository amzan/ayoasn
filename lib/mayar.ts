// Pembayaran QRIS lewat Mayar (headless API v2). Hanya untuk kode server: memakai kunci rahasia.
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL } from "@/lib/env";

// Sandbox: https://api.mayar.io/hl/v2
const API = process.env.MAYAR_API_URL || "https://api.mayar.id/hl/v2";
const mayarHeaders = () => ({
  Authorization: `Bearer ${process.env.MAYAR_API_KEY ?? ""}`,
  "Content-Type": "application/json",
});

/** Klien Supabase service_role (tanpa sesi): menulis orders dan memanggil fulfill_order. */
function adminDb() {
  return createClient(SUPABASE_URL, process.env.SUPABASE_SECRET_KEY ?? "", {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Buat payment request QRIS untuk order; kembalikan URL checkout Mayar, atau null bila gagal. */
export async function createMayarPayment(order: {
  id: string;
  amount: number;
  title: string;
  email: string | null;
  redirectUrl: string;
}): Promise<string | null> {
  const body: Record<string, unknown> = {
    name: `AyoASN: ${order.title}`,
    amount: order.amount,
    email: order.email ?? undefined,
    description: `Order ${order.id}`,
    paymentMethod: "qris",
    redirectUrl: order.redirectUrl,
  };
  const post = () =>
    fetch(`${API}/payments/create`, {
      method: "POST", headers: mayarHeaders(), body: JSON.stringify(body), signal: AbortSignal.timeout(15000),
    });
  try {
    let res = await post();
    let text = await res.text();
    if (text.includes("redirectUrl is not supported")) {
      // Dokumen Mayar: redirectUrl bisa ditolak untuk payment request; tetap lanjut tanpa itu.
      delete body.redirectUrl;
      res = await post();
      text = await res.text();
    }
    // Sebagian endpoint V2 membalas HTTP 200 dengan statusCode galat di body: andalkan data.id/link.
    const data = (JSON.parse(text) as { data?: { id?: string; link?: string } }).data;
    if (!res.ok || !data?.id || !data.link) {
      console.error("Mayar menolak payment request:", res.status, text);
      return null;
    }
    const { error } = await adminDb().from("orders").update({ mayar_id: data.id }).eq("id", order.id);
    if (error) {
      console.error("Gagal menyimpan id Mayar:", error.message);
      return null;
    }
    return data.link;
  } catch (err) {
    console.error("Gagal menghubungi Mayar:", err);
    return null;
  }
}

/**
 * Cek order pending (7 hari terakhir, maks. 3 per peserta / 10 per webhook) ke API Mayar dan lunasi yang sudah dibayar.
 * Isi webhook Mayar tidak bertanda tangan, jadi status selalu diambil langsung dari Mayar.
 */
export async function syncPendingOrders(userId?: string) {
  // Pembayaran belum dikonfigurasi: jangan sampai dashboard ikut gagal.
  if (!process.env.SUPABASE_SECRET_KEY || !process.env.MAYAR_API_KEY) return;
  const db = adminDb();
  let query = db
    .from("orders")
    .select("id, amount, mayar_id")
    .eq("status", "pending")
    .not("mayar_id", "is", null)
    .gt("created_at", new Date(Date.now() - 7 * 86_400_000).toISOString())
    .order("created_at", { ascending: false })
    // Kuota API Mayar 50 permintaan/menit per kunci: batasi jumlah cek per panggilan.
    .limit(userId ? 3 : 10);
  if (userId) query = query.eq("user_id", userId);
  const { data: orders, error } = await query;
  if (error) return console.error("Gagal membaca order pending:", error.message);

  await Promise.all(
    (orders ?? []).map(async (o) => {
      try {
        const res = await fetch(`${API}/payments/${o.mayar_id}`, {
          headers: mayarHeaders(), signal: AbortSignal.timeout(10000),
        });
        if (!res.ok) return;
        const p = ((await res.json()) as { data?: { status?: string; amount?: number } }).data;
        if (p?.status !== "paid" || p.amount !== o.amount) return;
        const { error } = await db.rpc("fulfill_order", { p_order_id: o.id, p_amount: o.amount });
        if (error) console.error("fulfill_order gagal:", o.id, error.message);
      } catch (err) {
        console.error("Gagal cek status Mayar:", o.id, err);
      }
    }),
  );
}
