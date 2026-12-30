"use server";

import { createHash } from "node:crypto";
import { refresh, revalidateTag } from "next/cache";
import { EMBEDDED_IMAGE_PREFIX, type EmbeddedImage, ImportFileError, readImportFile } from "@/lib/admin/import-file";
import { type BankPackage, type BankRow, findDuplicateRows, MAX_BANK_ROWS, parseBankRecords } from "@/lib/admin/question-bank";
import { fail, forbidden, getAdminClient, str } from "@/lib/admin/server";
import type { ActionResult, BankPreview, BankReport } from "@/lib/admin/types";
import { PACKAGES_TAG } from "@/lib/public-packages";

const BUCKET = "question-images";

type Admin = NonNullable<Awaited<ReturnType<typeof getAdminClient>>>;
type Upload = {
  rows: BankRow[];
  errors: BankPreview["errors"];
  duplicates: [number, number][];
  /** Gambar baru: path di Storage → isi. */
  images: Map<string, EmbeddedImage>;
  exportedAt: string | null;
};

async function readUpload(admin: Admin, formData: FormData): Promise<Upload | { error: string }> {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Pilih file .xlsx terlebih dahulu." };
  if (!file.name.toLowerCase().endsWith(".xlsx")) return { error: "Gunakan file .xlsx hasil unduhan bank soal." };

  const { data: packages, error } = await admin.supabase.from("packages").select("id, title, slug");
  if (error) return { error: "Gagal memuat daftar paket. Coba lagi." };

  try {
    const { records, images, exportedAt } = await readImportFile(await file.arrayBuffer(), file.name, MAX_BANK_ROWS);
    const parsed = parseBankRecords(records, packages as BankPackage[]);
    if (parsed.missingColumns.length) {
      return { error: `Kolom wajib tidak ditemukan: ${parsed.missingColumns.join(", ")}. Gunakan file hasil unduhan bank soal.` };
    }
    if (parsed.rows.length === 0 && parsed.errors.length === 0) return { error: "Tidak ada soal di file ini." };

    // Nama file gambar = hash isinya: mengunggah gambar yang sama lagi tidak menambah file di Storage.
    const storage = admin.supabase.storage.from(BUCKET);
    const used = new Map<string, EmbeddedImage>();
    const urls = new Map<string, string>();
    const swap = (url: string | null) => {
      if (!url?.startsWith(EMBEDDED_IMAGE_PREFIX)) return url;
      const known = urls.get(url);
      if (known) return known;
      const img = images.get(url);
      if (!img) throw new ImportFileError("URL gambar tidak valid di file. Tempel ulang gambarnya.");
      const path = `soal/bank/${createHash("sha256").update(img.data).digest("hex")}.${img.ext}`;
      used.set(path, img);
      const publicUrl = storage.getPublicUrl(path).data.publicUrl;
      urls.set(url, publicUrl);
      return publicUrl;
    };
    const rows = parsed.rows.map((r) => ({
      ...r,
      image_url: swap(r.image_url),
      options: r.options.map((o) => ({ ...o, image_url: swap(o.image_url) })),
    }));

    const dup = findDuplicateRows(rows);
    return {
      rows,
      errors: [...parsed.errors, ...dup.errors].sort((a, b) => a.row - b.row),
      duplicates: dup.existing,
      images: used,
      exportedAt,
    };
  } catch (err) {
    if (err instanceof ImportFileError) return { error: err.message };
    return { error: "File tidak bisa dibaca. Pastikan memakai file hasil unduhan bank soal." };
  }
}

/** Simulasi penuh di database (dibatalkan di akhir), sehingga angkanya sama dengan hasil penyimpanan. */
export async function previewBankReplace(formData: FormData): Promise<ActionResult<BankPreview>> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();
  const up = await readUpload(admin, formData);
  if ("error" in up) return fail(up.error);

  const preview: BankPreview = {
    total: up.rows.length + up.errors.length,
    errors: up.errors.slice(0, 200),
    errorCount: up.errors.length,
    duplicates: up.duplicates,
    images: up.images.size,
    exportedAt: up.exportedAt,
    report: null,
  };
  if (up.errors.length) return { ok: true, data: preview };

  const { data, error } = await admin.supabase.rpc("admin_replace_question_bank", {
    p_rows: up.rows,
    p_commit: false,
    p_exported_at: up.exportedAt,
  });
  if (error) return fail(error);
  return { ok: true, data: { ...preview, report: data as BankReport } };
}

export async function commitBankReplace(formData: FormData): Promise<ActionResult<BankReport>> {
  const admin = await getAdminClient();
  if (!admin) return forbidden();
  let expect: unknown = null;
  try {
    expect = JSON.parse(str(formData, "expect"));
  } catch {}
  if (!expect || typeof expect !== "object") return fail("Periksa file terlebih dahulu.");

  const up = await readUpload(admin, formData);
  if ("error" in up) return fail(up.error);
  if (up.errors.length) return fail("Masih ada baris yang salah. Perbaiki file lalu periksa ulang.");

  // Gambar lebih dulu, agar soal tidak pernah menunjuk ke gambar yang belum ada. Bila langkah
  // berikutnya gagal, gambarnya dibiarkan: tidak dirujuk siapa pun dan dipakai lagi saat diulang.
  const storage = admin.supabase.storage.from(BUCKET);
  const images = [...up.images];
  for (let i = 0; i < images.length; i += 5) {
    const results = await Promise.all(
      images.slice(i, i + 5).map(([path, img]) =>
        storage.upload(path, img.data, { contentType: img.contentType, cacheControl: "31536000", upsert: false }),
      ),
    );
    const failed = results.some(
      ({ error }) => error && (error as { statusCode?: string }).statusCode !== "409" && !/already exists/i.test(error.message),
    );
    if (failed) return fail("Gagal mengunggah gambar. Bank soal belum berubah. Coba lagi.");
  }

  const { data, error } = await admin.supabase.rpc("admin_replace_question_bank", {
    p_rows: up.rows,
    p_commit: true,
    p_expect: expect,
    p_exported_at: up.exportedAt,
  });
  if (error) return fail(error);
  revalidateTag(PACKAGES_TAG, "max"); // tingkat kesulitan paket di halaman publik bisa berubah
  refresh();
  return { ok: true, data: data as BankReport };
}
