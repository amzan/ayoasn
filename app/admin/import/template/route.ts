import { connection } from "next/server";
import { buildCsvTemplate, buildXlsxTemplate } from "@/lib/admin/import-template";
import { getSessionUser } from "@/lib/auth";

// GET /admin/import/template?format=xlsx|csv — hanya untuk admin.
export async function GET(request: Request) {
  await connection(); // selalu dinamis: hasilnya bergantung pada sesi
  const user = await getSessionUser();
  if (!user || user.role !== "admin" || user.aal !== "aal2") return new Response("Not found", { status: 404 });

  const format = new URL(request.url).searchParams.get("format") === "csv" ? "csv" : "xlsx";
  if (format === "csv") {
    return new Response(buildCsvTemplate(), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="template-soal-ayoasn.csv"',
        "Cache-Control": "no-store",
      },
    });
  }
  return new Response(await buildXlsxTemplate(), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="template-soal-ayoasn.xlsx"',
      "Cache-Control": "no-store",
    },
  });
}
