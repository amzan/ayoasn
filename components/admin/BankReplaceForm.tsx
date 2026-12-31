"use client";

import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { commitBankReplace, previewBankReplace } from "@/app/admin/_actions/question-bank";
import type { BankPreview, BankReport } from "@/lib/admin/types";
import { SectionProgress } from "./SectionProgress";
import { Badge, buttonClass, Card, Field, formatDate, Notice } from "./ui";

export function BankReplaceForm() {
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<BankPreview | null>(null);
  const [done, setDone] = useState<BankReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [step, setStep] = useState<"check" | "save" | null>(null);
  const [pending, startTransition] = useTransition();

  function reset() {
    setPreview(null);
    setDone(null);
    setError(null);
    setAgreed(false);
  }

  function check() {
    if (!file) return;
    reset();
    setStep("check");
    startTransition(async () => {
      try {
        const fd = new FormData();
        fd.set("file", file);
        const res = await previewBankReplace(fd);
        if (!res.ok) setError(res.error);
        else setPreview(res.data ?? null);
      } catch {
        setError("Gagal memeriksa file. Bila file baru saja disimpan ulang, pilih lagi filenya (maks. 20 MB).");
      }
    });
  }

  function save() {
    if (!file || !preview?.report) return;
    setError(null);
    setStep("save");
    const fd = new FormData();
    fd.set("file", file);
    fd.set("expect", JSON.stringify(preview.report));
    startTransition(async () => {
      try {
        const res = await commitBankReplace(fd);
        setPreview(null);
        setAgreed(false);
        if (!res.ok) return setError(res.error);
        setDone(res.data ?? null);
        setFile(null);
        if (fileRef.current) fileRef.current.value = "";
      } catch {
        setPreview(null);
        setAgreed(false);
        setError(
          "Koneksi terputus sebelum ada jawaban dari server. Klik Periksa file lagi: bila semua soal tertulis tidak berubah, penyimpanan tadi sudah berhasil.",
        );
      }
    });
  }

  const report = preview?.report;
  return (
    <div className="space-y-6">
      <Card>
        <form
          className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            check();
          }}
        >
          <Field label="File bank soal hasil revisi (.xlsx, maks. 20 MB)" htmlFor="bank-file">
            <input
              ref={fileRef}
              id="bank-file"
              type="file"
              required
              disabled={pending}
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={(e) => {
                setFile(e.target.files?.[0] ?? null);
                reset();
              }}
              className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:font-semibold file:text-brand-700 hover:file:bg-brand-100"
            />
          </Field>
          <button type="submit" disabled={!file || pending} className={buttonClass.primary}>
            {pending && step === "check" ? "Memeriksa…" : "Periksa file"}
          </button>
        </form>
        <p className="mt-3 text-xs text-slate-500">Memeriksa file tidak mengubah apa pun.</p>
      </Card>

      {error && <Notice tone="error">{error}</Notice>}

      {done && (
        <>
          <Notice tone="success">
            Bank soal sudah diganti: {summary(done)}. Unduh file baru sebelum merevisi lagi.{" "}
            <Link href="/admin/paket" className="font-semibold underline">
              Lihat paket
            </Link>
          </Notice>
          <Card>
            <PackageTable report={done} />
          </Card>
        </>
      )}

      {preview && preview.errorCount > 0 && (
        <Card>
          <Notice tone="error">
            {preview.errorCount} dari {preview.total} baris bermasalah. Tidak ada yang bisa disimpan sampai semuanya benar.
            {preview.errorCount > preview.errors.length && ` Menampilkan ${preview.errors.length} baris pertama.`}
          </Notice>
          <ul className="mt-3 max-h-96 space-y-2 overflow-y-auto text-sm">
            {preview.errors.map((e) => (
              <li key={e.row} className="rounded-lg border border-red-100 bg-red-50/50 px-3 py-2">
                <span className="font-semibold text-red-700">Baris {e.row}:</span>{" "}
                <span className="text-slate-700">{e.messages.join(" ")}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {preview && report && (
        <Card className="space-y-4">
          <div>
            <h2 className="font-semibold">Yang akan terjadi bila disimpan</h2>
            <p className="mt-1 text-sm text-slate-600">
              {summary(report)}
              {preview.images > 0 && `, ${preview.images} gambar baru`}
              {report.topics_created > 0 && `, ${report.topics_created} sub-materi baru`}.
            </p>
          </div>

          <Warnings preview={preview} report={report} />
          <PackageTable report={report} />

          <div className="space-y-3 border-t border-slate-100 pt-4">
            <label className="flex cursor-pointer items-start gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={agreed}
                disabled={pending}
                onChange={(e) => setAgreed(e.target.checked)}
                className="mt-0.5 size-4 accent-brand-600"
              />
              <span>Saya sudah menyimpan file unduhan asli sebagai cadangan dan setuju soal lama diganti.</span>
            </label>
            <button type="button" onClick={save} disabled={!agreed || pending} className={buttonClass.primary}>
              {pending && step === "save" ? "Menyimpan…" : `Ganti soal di ${report.packages.length} paket`}
            </button>
          </div>
        </Card>
      )}
    </div>
  );
}

function summary(r: BankReport): string {
  const parts = [`${r.updated} soal diperbarui`, `${r.inserted} soal baru`, `${r.unchanged} tidak berubah`];
  if (r.deleted) parts.push(`${r.deleted} soal lama dihapus`);
  if (r.archived) parts.push(`${r.archived} soal lama dinonaktifkan karena pernah dikerjakan peserta`);
  return parts.join(", ");
}

function Warnings({ preview, report }: { preview: BankPreview; report: BankReport }) {
  const items: string[] = [];
  if (report.active_attempts > 0) {
    items.push(
      `${report.active_attempts} peserta sedang mengerjakan paket ini dan soalnya bisa berubah di tengah ujian. Aktifkan Hold dan tunggu mereka selesai.`,
    );
  }
  if (report.stale > 0) {
    items.push(
      `${report.stale} soal diubah atau dibuat di web setelah file ini diunduh (${formatDate(preview.exportedAt, true)}). Perubahan itu akan tertimpa.`,
    );
  }
  if (!preview.exportedAt) {
    items.push("Waktu unduh tidak ada di file, jadi perubahan yang dibuat di web setelah file diunduh tidak bisa dideteksi.");
  }
  const rowList = (rows: number[]) => {
    const unique = [...new Set(rows)];
    return `baris ${unique.slice(0, 10).join(", ")}${unique.length > 10 ? `, dan ${unique.length - 10} lainnya` : ""}`;
  };
  const { overEmptyCell, pictureMissing } = preview.bankImages;
  if (overEmptyCell.length > 0) {
    items.push(`Gambar lama di atas sel yang kosong diabaikan (${rowList(overEmptyCell)}). Bila gambarnya masih dipakai, isi lagi URL di selnya.`);
  }
  if (pictureMissing.length > 0) {
    items.push(`Gambar dihapus tetapi URL-nya masih ada di sel, jadi gambar tetap dipakai (${rowList(pictureMissing)}). Untuk menghapusnya, kosongkan juga selnya.`);
  }
  if (report.history_changed > 0) {
    items.push(
      `${report.history_changed} soal yang diperbarui pernah dikerjakan peserta. Pembahasan di riwayat mereka ikut memakai versi baru; skor tidak dihitung ulang. Bila isinya soal yang berbeda sama sekali, kosongkan id_soal agar menjadi soal baru.`,
    );
  }
  if (preview.duplicates.length > 0) {
    const shown = preview.duplicates.slice(0, 10).map(([a, b]) => `${a} & ${b}`).join(", ");
    items.push(`${preview.duplicates.length} soal kembar sudah ada di bank soal (baris ${shown}${preview.duplicates.length > 10 ? ", …" : ""}).`);
  }
  if (report.untouched.length > 0) {
    items.push(`${report.untouched.length} paket tidak ada di file dan tidak diubah: ${report.untouched.join(", ")}.`);
  }
  if (items.length === 0) return null;
  return (
    <ul className="list-disc space-y-1 rounded-lg border border-amber-200 bg-amber-50 py-2 pr-3 pl-7 text-sm text-amber-900">
      {items.map((t) => (
        <li key={t}>{t}</li>
      ))}
    </ul>
  );
}

function PackageTable({ report }: { report: BankReport }) {
  const shortage = (p: BankReport["packages"][number]) =>
    p.sections.filter((s) => s.assigned < s.question_count).map((s) => `${s.subtest} kurang ${s.question_count - s.assigned}`);
  const short = report.packages.filter((p) => shortage(p).length > 0).length;
  if (report.packages.length === 0) return <p className="text-sm text-slate-600">Tidak ada paket yang diganti isinya.</p>;
  return (
    <div>
      <h3 className="text-sm font-semibold text-slate-700">Stok soal per paket</h3>
      {short > 0 && (
        <p className="mt-1 text-sm text-amber-800">
          {short} paket kekurangan soal. Penggantian tetap bisa disimpan, tetapi peserta tidak bisa memulai paket itu sampai soalnya lengkap.
        </p>
      )}
      <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200">
        {report.packages.map((p) => {
          const lack = shortage(p);
          return (
            <li key={p.id} className="flex flex-col gap-3 px-3 py-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <Link href={`/admin/paket/${p.id}/soal`} className="text-sm font-semibold text-slate-900 hover:text-brand-600">
                    {p.title}
                  </Link>
                  {p.is_published ? <Badge tone="green">Terbit</Badge> : <Badge>Draf</Badge>}
                  {lack.length > 0 && <Badge tone="amber">Stok kurang: {lack.join(", ")}</Badge>}
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  {p.before} → {p.after} soal
                </p>
              </div>
              <SectionProgress sections={p.sections} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
