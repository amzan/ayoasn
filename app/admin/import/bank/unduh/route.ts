import { connection } from "next/server";
import { type EmbeddedImage, MAX_IMAGE_BYTES, sniffImage } from "@/lib/admin/import-file";
import { type BankExport, buildBankWorkbook } from "@/lib/admin/question-bank";
import { getAdminClient } from "@/lib/admin/server";
import { SUPABASE_URL } from "@/lib/env";
import { dbErrorMessage } from "@/lib/errors";

const IMAGE_BASE = `${SUPABASE_URL}/storage/v1/object/public/question-images/`;
/** Sisakan ruang agar file masih muat saat diunggah kembali (batas 20 MB). */
const MAX_TOTAL_IMAGE_BYTES = 14 * 1024 * 1024;

/** Ambil gambar soal dari Storage. Yang gagal atau berasal dari luar tetap ditulis sebagai URL. */
async function loadImages(data: BankExport): Promise<Map<string, EmbeddedImage>> {
  const urls = [...new Set(data.questions.flatMap((q) => [q.image_url, ...q.options.map((o) => o.image_url)]))].filter(
    (u): u is string => Boolean(u?.startsWith(IMAGE_BASE)),
  );
  const images = new Map<string, EmbeddedImage>();
  let total = 0;
  const load = async (url: string) => {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(10_000) });
        if (!res.ok) continue;
        const bytes = new Uint8Array(await res.arrayBuffer());
        const type = sniffImage(bytes);
        if (!type || bytes.byteLength > MAX_IMAGE_BYTES || total + bytes.byteLength > MAX_TOTAL_IMAGE_BYTES) return;
        total += bytes.byteLength;
        images.set(url, { data: bytes, ...type });
        return;
      } catch {}
    }
  };
  const queue = urls.values();
  await Promise.all(
    Array.from({ length: 16 }, async () => {
      for (const url of queue) await load(url);
    }),
  );
  return images;
}

// GET /admin/import/bank/unduh — seluruh bank soal sebagai .xlsx, hanya untuk admin.
export async function GET() {
  await connection(); // selalu dinamis: hasilnya bergantung pada sesi
  const admin = await getAdminClient();
  if (!admin) return new Response("Not found", { status: 404 });

  const { data, error } = await admin.supabase.rpc("admin_export_questions");
  if (error || !data) return new Response(`Bank soal gagal diunduh. ${dbErrorMessage(error)}`, { status: 500 });

  // sv-SE: "2026-12-31 14:05"
  const stamp = new Date()
    .toLocaleString("sv-SE", { timeZone: "Asia/Jakarta", dateStyle: "short", timeStyle: "short" })
    .replace(" ", "-")
    .replace(":", "");
  const bank = data as BankExport;
  return new Response(await buildBankWorkbook(bank, await loadImages(bank)), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="bank-soal-ayoasn-${stamp}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
