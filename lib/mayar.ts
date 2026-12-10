// Pembayaran QRIS lewat Mayar (headless API v2). Hanya untuk kode server: memakai kunci rahasia.
import { createClient } from "@supabase/supabase-js";
import { SITE_URL, SUPABASE_URL } from "@/lib/env";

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

/** Kunci belum lengkap = halaman bayar memakai QRIS statis dengan verifikasi manual. */
export const isMayarConfigured = () => Boolean(process.env.SUPABASE_SECRET_KEY && process.env.MAYAR_API_KEY);

/** Masa berlaku tautan bayar, sekaligus rentang order yang dicek ulang oleh syncPendingOrders. */
const PAYABLE_MS = 7 * 86_400_000;
export const isOrderExpired = (createdAt: string) => Date.now() > new Date(createdAt).getTime() + PAYABLE_MS;

interface MayarPayment {
  status?: string;
  amount?: number;
  linkUrl?: string;
}

/** Detail payment request; "missing" bila Mayar tidak mengenalnya. Melempar galat bila Mayar tidak bisa dihubungi. */
async function getMayarPayment(mayarId: string): Promise<MayarPayment | "missing"> {
  const res = await fetch(`${API}/payments/${mayarId}`, {
    headers: mayarHeaders(), signal: AbortSignal.timeout(10000),
  });
  if (res.status === 404) return "missing";
  const body = (await res.json()) as { statusCode?: number; data?: MayarPayment };
  // Sebagian endpoint V2 membalas HTTP 200 dengan statusCode galat di body.
  if (body.statusCode === 404) return "missing";
  if (!res.ok || !body.data?.status) throw new Error(`Mayar membalas ${res.status}/${body.statusCode}`);
  return body.data;
}

/**
 * URL checkout QRIS untuk order: pakai ulang payment request yang masih terbuka, atau buat baru.
 * Null bila gagal. Pemanggil wajib memastikan order milik peserta dan masih pending.
 */
export async function getMayarCheckoutUrl(order: {
  id: string;
  amount: number;
  title: string;
  email: string | null;
  mayarId: string | null;
  createdAt: string;
}): Promise<string | null> {
  const returnUrl = `${SITE_URL}/bayar/${order.id}`;
  const body: Record<string, unknown> = {
    name: `AyoASN: ${order.title}`,
    amount: order.amount,
    email: order.email ?? undefined,
    description: `Order ${order.id}`,
    paymentMethod: "qris",
    redirectUrl: returnUrl,
    expiredAt: new Date(new Date(order.createdAt).getTime() + PAYABLE_MS).toISOString(),
  };
  const post = () =>
    fetch(`${API}/payments/create`, {
      method: "POST", headers: mayarHeaders(), body: JSON.stringify(body), signal: AbortSignal.timeout(15000),
    });
  try {
    if (order.mayarId) {
      // Jangan membuat tagihan kedua selama yang pertama masih bisa (atau sudah) dibayar.
      const existing = await getMayarPayment(order.mayarId);
      if (existing !== "missing" && !["closed", "expired"].includes(existing.status ?? "")) {
        // Sudah lunas: halaman bayar akan melunasi order saat dibuka.
        return existing.status === "paid" ? returnUrl : (existing.linkUrl ?? null);
      }
    }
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
    // Hanya simpan bila belum didahului klik lain; tautan yang id-nya tidak tersimpan tidak boleh dibayar.
    const update = adminDb().from("orders").update({ mayar_id: data.id }).eq("id", order.id);
    const { data: saved, error } = await (
      order.mayarId ? update.eq("mayar_id", order.mayarId) : update.is("mayar_id", null)
    ).select("id");
    if (error || !saved?.length) {
      console.error("Gagal menyimpan id Mayar:", order.id, error?.message ?? "didahului permintaan lain");
      return null;
    }
    return data.link;
  } catch (err) {
    console.error("Gagal menghubungi Mayar:", err);
    return null;
  }
}

/**
 * Cek order yang belum lunas ke API Mayar dan lunasi yang sudah dibayar; kembalikan jumlah order yang dicek.
 * Isi webhook Mayar tidak bertanda tangan, jadi status selalu diambil langsung dari Mayar.
 * Order "rejected" ikut dicek: pembayaran yang masuk setelah admin menolak tetap membuka akses.
 * Tanpa orderId/mayarIds hanya order 7 hari terakhir (maks. 3 per peserta / 10 per webhook).
 */
export async function syncPendingOrders(filter: { userId?: string; orderId?: string; mayarIds?: string[] } = {}) {
  // Pembayaran belum dikonfigurasi: jangan sampai halaman pemanggil ikut gagal.
  if (!isMayarConfigured()) return 0;
  const db = adminDb();
  let query = db
    .from("orders")
    .select("id, amount, mayar_id")
    .neq("status", "paid")
    .not("mayar_id", "is", null)
    .order("created_at", { ascending: false })
    // Kuota API Mayar 50 permintaan/menit per kunci: batasi jumlah cek per panggilan.
    .limit(filter.userId ? 3 : 10);
  if (filter.userId) query = query.eq("user_id", filter.userId);
  if (filter.orderId) query = query.eq("id", filter.orderId);
  else if (filter.mayarIds) query = query.in("mayar_id", filter.mayarIds);
  else query = query.gt("created_at", new Date(Date.now() - PAYABLE_MS).toISOString());
  const { data: orders, error } = await query;
  if (error) {
    console.error("Gagal membaca order pending:", error.message);
    return 0;
  }

  await Promise.all(
    (orders ?? []).map(async (o) => {
      try {
        const p = await getMayarPayment(o.mayar_id);
        if (p === "missing" || p.status !== "paid") return;
        if (p.amount !== o.amount) {
          return console.error("Nominal Mayar tidak cocok, periksa manual:", o.id, p.amount, o.amount);
        }
        const { error } = await db.rpc("fulfill_order", { p_order_id: o.id, p_amount: o.amount });
        if (error) console.error("fulfill_order gagal:", o.id, error.message);
      } catch (err) {
        console.error("Gagal cek status Mayar:", o.id, err);
      }
    }),
  );
  return orders?.length ?? 0;
}
