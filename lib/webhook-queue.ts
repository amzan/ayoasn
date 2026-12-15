// Antrean pengecekan webhook Mayar. Webhook tidak bertanda tangan sehingga siapa pun bisa memanggilnya,
// padahal kuota API Mayar hanya 50 permintaan/menit: sebanyak apa pun panggilan yang masuk, pengecekan
// paling sering satu kali per INTERVAL_MS. Panggilan yang datang di sela-selanya digabung, bukan dibuang.

export const INTERVAL_MS = 40_000;
/** Id yang diingat per giliran; selebihnya tetap terjaring pengecekan order terbaru. */
const MAX_IDS = 40;

type Sync = (filter?: { mayarIds: string[] }) => Promise<number>;

/** Satu instans per proses server. Kembaliannya menerima id dari satu panggilan webhook. */
export function createWebhookQueue(sync: Sync, intervalMs = INTERVAL_MS) {
  let ids = new Set<string>();
  let calls = 0;
  let scheduled = false;
  let nextRun = 0;

  async function flush() {
    await new Promise((resolve) => setTimeout(resolve, Math.max(0, nextRun - Date.now())));
    const batch = { ids: [...ids], calls };
    ids = new Set();
    calls = 0;
    scheduled = false;
    nextRun = Date.now() + intervalMs;
    const matched = batch.ids.length > 0 ? await sync({ mayarIds: batch.ids }) : 0;
    // Id tidak dikenal, atau panggilan palsu bisa tercampur dengan yang asli: cek juga order terbaru.
    if (!matched || batch.calls > 1) await sync();
  }

  /** Mengembalikan pekerjaan untuk dijalankan, atau null bila sudah ada giliran yang menunggu. */
  return (mayarIds: string[]): (() => Promise<void>) | null => {
    calls++;
    for (const id of mayarIds) if (ids.size < MAX_IDS) ids.add(id);
    if (scheduled) return null;
    scheduled = true;
    return flush;
  };
}

/** Baca body JSON paling besar maxBytes; null bila kebesaran atau bukan JSON. */
export async function readSmallJson(request: Request, maxBytes: number): Promise<unknown> {
  if (!request.body || Number(request.headers.get("content-length")) > maxBytes) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    // Content-Length bisa tidak ada atau bohong, jadi dihitung sambil dibaca.
    for await (const chunk of request.body as unknown as AsyncIterable<Uint8Array>) {
      size += chunk.byteLength;
      if (size > maxBytes) return null;
      chunks.push(chunk);
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return null;
  }
}
