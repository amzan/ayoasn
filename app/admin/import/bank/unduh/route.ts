import { connection } from "next/server";
import { type BankExport, buildBankWorkbook } from "@/lib/admin/question-bank";
import { getAdminClient } from "@/lib/admin/server";
import { dbErrorMessage } from "@/lib/errors";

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
  return new Response(await buildBankWorkbook(data as BankExport), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="bank-soal-ayoasn-${stamp}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
