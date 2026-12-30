"use server";

import { z } from "zod";
import { EMBEDDED_IMAGE_PREFIX, type EmbeddedImage, ImportFileError, readImportFile } from "@/lib/admin/import-file";
import { type ImportRow, parseImportRecords, type ParsedImport } from "@/lib/admin/question-input";
import { isBankFile } from "@/lib/admin/question-bank";
import { fail, forbidden, getAdminClient, str } from "@/lib/admin/server";
import type { ActionResult, ImportCommitResult, ImportPreview } from "@/lib/admin/types";
import type { Subtest } from "@/lib/exam/types";

const BUCKET = "question-images";

type Upload = { parsed: ParsedImport; images: Map<string, EmbeddedImage> };

async function parseUpload(formData: FormData): Promise<Upload | { error: string }> {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Pilih file .xlsx atau .csv terlebih dahulu." };
  try {
    const { records, images } = await readImportFile(await file.arrayBuffer(), file.name);
    // Import selalu menambah soal, jadi file bank soal di sini akan menggandakan seluruh isinya.
    if (isBankFile(records)) {
      return { error: "Ini file unduhan bank soal. Unggah lewat halaman Unduh & Ganti Bank Soal agar soalnya tidak menjadi ganda." };
    }
    const parsed = parseImportRecords(records);
    if (parsed.missingColumns.length) {
      return {
        error: `Kolom wajib tidak ditemukan: ${parsed.missingColumns.join(", ")}. Gunakan template agar nama kolom sesuai.`,
      };
    }
    if (parsed.rows.length === 0 && parsed.errors.length === 0) return { error: "Tidak ada soal di file ini." };
    return { parsed, images };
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
      images: rowImageUrls(rows).filter((u) => u.startsWith(EMBEDDED_IMAGE_PREFIX)).length,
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

  // Unggah gambar dari dalam file Excel, lalu ganti placeholder dengan URL publik.
  const tokens = [...new Set(rowImageUrls(res.parsed.rows).filter((u) => u.startsWith(EMBEDDED_IMAGE_PREFIX)))];
  if (tokens.some((t) => !res.images.has(t))) return fail("URL gambar tidak valid di file. Tempel ulang gambarnya.");
  const storage = admin.supabase.storage.from(BUCKET);
  const uploaded = new Map<string, string>();
  const paths: string[] = [];
  const year = new Date().getFullYear();
  try {
    for (let i = 0; i < tokens.length; i += 5) {
      await Promise.all(
        tokens.slice(i, i + 5).map(async (token) => {
          const img = res.images.get(token)!;
          const path = `soal/${year}/${crypto.randomUUID()}.${img.ext}`;
          const { error } = await storage.upload(path, img.data, {
            contentType: img.contentType,
            cacheControl: "31536000",
            upsert: false,
          });
          if (error) throw error;
          paths.push(path);
          uploaded.set(token, storage.getPublicUrl(path).data.publicUrl);
        }),
      );
    }
  } catch {
    if (paths.length) await storage.remove(paths);
    return fail("Gagal mengunggah gambar dari file Excel. Coba lagi.");
  }
  const swap = (u: string | null) => (u && uploaded.get(u)) || u;
  const rows = res.parsed.rows.map((r) => ({
    ...r,
    image_url: swap(r.image_url),
    options: r.options.map((o) => ({ ...o, image_url: swap(o.image_url) })),
  }));

  const { data, error } = await admin.supabase.rpc("admin_import_questions", {
    p_rows: rows,
    p_package_id: packageId || null,
  });
  if (error) {
    if (paths.length) await storage.remove(paths);
    return fail(error);
  }
  return { ok: true, data: { ...(data as ImportCommitResult), images: paths.length } };
}

function rowImageUrls(rows: ImportRow[]): string[] {
  return rows.flatMap((r) => [r.image_url, ...r.options.map((o) => o.image_url)]).filter((u): u is string => Boolean(u));
}
