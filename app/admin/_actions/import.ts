"use server";

import { z } from "zod";
import { ImportFileError, readSpreadsheet } from "@/lib/admin/import-file";
import { parseImportRecords, type ParsedImport } from "@/lib/admin/question-input";
import { fail, forbidden, getAdminClient, str } from "@/lib/admin/server";
import type { ActionResult, ImportCommitResult, ImportPreview } from "@/lib/admin/types";
import type { Subtest } from "@/lib/exam/types";

async function parseUpload(formData: FormData): Promise<{ parsed: ParsedImport } | { error: string }> {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Pilih file .xlsx atau .csv terlebih dahulu." };
  try {
    const parsed = parseImportRecords(await readSpreadsheet(await file.arrayBuffer(), file.name));
    if (parsed.missingColumns.length) {
      return {
        error: `Kolom wajib tidak ditemukan: ${parsed.missingColumns.join(", ")}. Gunakan template agar nama kolom sesuai.`,
      };
    }
    if (parsed.rows.length === 0 && parsed.errors.length === 0) return { error: "Tidak ada soal di file ini." };
    return { parsed };
  } catch (err) {
    if (err instanceof ImportFileError) return { error: err.message };
    return { error: "File tidak bisa dibaca. Pastikan memakai template AyoASN." };
  }
}

export async function previewImport(formData: FormData): Promise<ActionResult<ImportPreview>> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();
  const res = await parseUpload(formData);
  if ("error" in res) return fail(res.error);
  const { rows, errors } = res.parsed;

  const { data: topicData } = await admin.supabase.from("topics").select("subtest, name");
  const existing = new Set((topicData ?? []).map((t: { subtest: string; name: string }) => `${t.subtest}|${t.name.toLowerCase()}`));
  const newTopics = [
    ...new Set(
      rows.filter((r) => r.topic && !existing.has(`${r.subtest}|${r.topic.toLowerCase()}`)).map((r) => `${r.subtest} · ${r.topic}`),
    ),
  ];

  const counts: Record<Subtest, number> = { TWK: 0, TIU: 0, TKP: 0 };
  for (const r of rows) counts[r.subtest]++;

  return {
    ok: true,
    data: {
      total: rows.length + errors.length,
      valid: rows.length,
      counts,
      newTopics,
      errors: errors.slice(0, 200),
      sample: rows.slice(0, 5).map((r) => ({
        row: r.row,
        subtest: r.subtest,
        topic: r.topic,
        body: r.body.length > 160 ? `${r.body.slice(0, 159)}…` : r.body,
        answer:
          r.subtest === "TKP"
            ? `Bobot ${r.options.map((o) => `${o.label}=${o.weight}`).join(" ")}`
            : `Kunci ${r.options.find((o) => o.is_correct)?.label}`,
      })),
    },
  };
}

export async function commitImport(formData: FormData): Promise<ActionResult<ImportCommitResult>> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();
  const res = await parseUpload(formData);
  if ("error" in res) return fail(res.error);
  if (res.parsed.errors.length) return fail("Masih ada baris yang salah. Perbaiki file lalu periksa ulang.");

  const packageId = str(formData, "package_id");
  if (packageId && !z.uuid().safeParse(packageId).success) return fail("Paket tidak valid.");

  const { data, error } = await admin.supabase.rpc("admin_import_questions", {
    p_rows: res.parsed.rows,
    p_package_id: packageId || null,
  });
  if (error) return fail(error);
  return { ok: true, data: data as ImportCommitResult };
}
