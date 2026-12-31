"use client";

import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { commitImport, previewImport } from "@/app/admin/_actions/import";
import type { ImportCommitResult, ImportPreview } from "@/lib/admin/types";
import { buttonClass, Card, Field, inputClass, Notice, SubtestBadge } from "./ui";

export function ImportForm({ packages }: { packages: { id: string; title: string }[] }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [packageId, setPackageId] = useState("");
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [done, setDone] = useState<ImportCommitResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [step, setStep] = useState<"check" | "save" | null>(null);

  function formData() {
    const fd = new FormData();
    if (file) fd.set("file", file);
    fd.set("package_id", packageId);
    return fd;
  }

  function check() {
    setError(null);
    setPreview(null);
    setDone(null);
    setStep("check");
    startTransition(async () => {
      try {
        const res = await previewImport(formData());
        if (!res.ok) setError(res.error);
        else setPreview(res.data ?? null);
      } catch {
        setError("Gagal mengunggah file. Periksa koneksi (maks. 20 MB) lalu coba lagi.");
      }
    });
  }

  function save() {
    setError(null);
    setStep("save");
    startTransition(async () => {
      try {
        const res = await commitImport(formData());
        if (!res.ok) setError(res.error);
        else {
          setDone(res.data ?? null);
          setPreview(null);
          setFile(null);
          if (fileRef.current) fileRef.current.value = "";
        }
      } catch {
        setError("Gagal menyimpan. Periksa koneksi lalu coba lagi.");
      }
    });
  }

  return (
    <div className="space-y-6">
      <Card>
        <form
          className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            check();
          }}
        >
          <Field label="File soal (.xlsx maks. 20 MB termasuk gambar, atau .csv maks. 5 MB)" htmlFor="import-file">
            <input
              ref={fileRef}
              id="import-file"
              type="file"
              required
              accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
              onChange={(e) => {
                setFile(e.target.files?.[0] ?? null);
                setPreview(null);
                setDone(null);
                setError(null);
              }}
              className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:font-semibold file:text-brand-700 hover:file:bg-brand-100"
            />
          </Field>
          <Field label="Paket bila kolom paket kosong (opsional)" htmlFor="import-package">
            <select
              id="import-package"
              value={packageId}
              onChange={(e) => {
                setPackageId(e.target.value);
                setPreview(null);
              }}
              className={inputClass}
            >
              <option value="">— Hanya simpan ke bank soal —</option>
              {packages.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          </Field>
          <button type="submit" disabled={!file || pending} className={buttonClass.primary}>
            {pending && step === "check" ? "Memeriksa…" : "Periksa file"}
          </button>
        </form>
      </Card>

      {error && <Notice tone="error">{error}</Notice>}

      {done && (
        <Notice tone="success">
          {done.inserted} soal berhasil diimpor
          {done.attached > 0 && `, ${done.attached} di antaranya dipasang ke paket`}
          {done.topics_created > 0 && `, ${done.topics_created} sub-materi baru dibuat`}
          {(done.images ?? 0) > 0 && `, ${done.images} gambar diunggah`}.{" "}
          <Link href="/admin/soal" className="font-semibold underline">
            Lihat bank soal
          </Link>
          {done.attached > 0 && (
            <>
              {" · "}
              <Link href="/admin/paket" className="font-semibold underline">
                Lihat paket
              </Link>
            </>
          )}
        </Notice>
      )}

      {preview && (
        <Card className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-semibold">Hasil pemeriksaan</h2>
              <p className="text-sm text-slate-600">
                {preview.valid} dari {preview.total} baris siap diimpor · TWK {preview.counts.TWK} · TIU {preview.counts.TIU} · TKP{" "}
                {preview.counts.TKP}
                {preview.images > 0 && ` · ${preview.images} gambar dari file`}
              </p>
            </div>
            {preview.errors.length === 0 && (
              <button type="button" onClick={save} disabled={pending} className={buttonClass.primary}>
                {pending && step === "save" ? "Menyimpan…" : `Simpan ${preview.valid} soal`}
              </button>
            )}
          </div>

          {preview.errors.length > 0 && (
            <div>
              <Notice tone="error">
                {preview.errors.length} baris bermasalah. Tidak ada soal yang disimpan sampai semua baris benar — perbaiki file lalu
                periksa ulang.
              </Notice>
              <ul className="mt-3 max-h-80 space-y-2 overflow-y-auto text-sm">
                {preview.errors.map((e) => (
                  <li key={e.row} className="rounded-lg border border-red-100 bg-red-50/50 px-3 py-2">
                    <span className="font-semibold text-red-700">Baris {e.row}:</span>{" "}
                    <span className="text-slate-700">{e.messages.join(" ")}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {preview.valid > 0 && (
            <p className="text-sm text-slate-600">
              Dipasang ke:{" "}
              <span className="font-medium">
                {[
                  ...preview.packages.map((p) => `${p.title} (${p.count} soal)`),
                  ...(preview.unassigned ? [`hanya bank soal (${preview.unassigned} soal)`] : []),
                ].join(", ")}
              </span>
            </p>
          )}

          {preview.newTopics.length > 0 && (
            <p className="text-sm text-slate-600">
              Sub-materi baru yang akan dibuat: <span className="font-medium">{preview.newTopics.join(", ")}</span>
            </p>
          )}

          {preview.sample.length > 0 && (
            <div>
              <h3 className="mb-2 text-sm font-semibold text-slate-700">Contoh baris valid</h3>
              <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 text-sm">
                {preview.sample.map((s) => (
                  <li key={s.row} className="flex gap-3 px-3 py-2">
                    <span className="w-14 shrink-0 text-xs text-slate-400">Baris {s.row}</span>
                    <SubtestBadge subtest={s.subtest} />
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 text-slate-800">{s.body}</span>
                      <span className="text-xs text-slate-500">
                        {s.topic ?? "Tanpa sub-materi"} · {s.answer}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
