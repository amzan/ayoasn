"use client";

import { useState, useTransition } from "react";
import { clearQuestions } from "@/app/admin/_actions/question-bank";
import type { ActionResult, ClearReport } from "@/lib/admin/types";
import { buttonClass, Card, Field, inputClass, Notice } from "./ui";

const CONFIRM = "HAPUS";

/** Kosongkan satu paket atau seluruh bank soal: pilih cakupan → lihat jumlahnya → ketik HAPUS. */
export function ClearQuestions({ onHold, packages }: { onHold: boolean; packages: { id: string; title: string }[] }) {
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState(""); // "" = semua paket & bank soal
  const [report, setReport] = useState<ClearReport | null>(null);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function reset() {
    setReport(null);
    setTyped("");
    setError(null);
    setDone(null);
  }

  function run(expect: ClearReport | null) {
    reset();
    startTransition(async () => {
      let res: ActionResult<ClearReport>;
      try {
        res = await clearQuestions(scope || null, expect);
      } catch {
        return setError("Koneksi terputus sebelum ada jawaban dari server. Klik Periksa lagi untuk melihat keadaan terakhir.");
      }
      if (!res.ok) return setError(res.error);
      if (!res.data) return;
      if (!expect) return setReport(res.data);
      setDone(`Selesai: ${summary(res.data)}.`);
    });
  }

  if (!open) {
    return (
      <div className="mb-4 flex justify-end">
        <button type="button" onClick={() => setOpen(true)} className={buttonClass.danger}>
          Hapus semua soal
        </button>
      </div>
    );
  }

  const empty = report !== null && report.deleted + report.archived + report.shared + report.packages === 0;
  return (
    <Card className="mb-4 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold text-red-700">Hapus semua soal</h2>
          <p className="mt-1 text-sm text-slate-600">
            Soal dikeluarkan dari paket sekaligus dihapus dari bank soal. Paketnya sendiri tetap ada. Soal yang pernah dikerjakan
            peserta hanya dinonaktifkan, supaya nilai dan pembahasan mereka tidak hilang.
          </p>
        </div>
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            reset();
            setOpen(false);
          }}
          className={buttonClass.ghost}
        >
          Tutup
        </button>
      </div>

      <p className="text-sm text-slate-600">
        Simpan cadangan lebih dulu:{" "}
        <a href="/admin/import/bank/unduh" download className="font-semibold text-brand-700 underline">
          unduh semua soal (.xlsx)
        </a>
        . File itu bisa diunggah kembali bila soal lama dibutuhkan lagi.
      </p>

      <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <Field label="Soal yang dihapus" htmlFor="clear-scope">
          <select
            id="clear-scope"
            value={scope}
            disabled={pending}
            onChange={(e) => {
              setScope(e.target.value);
              reset();
            }}
            className={inputClass}
          >
            <option value="">Semua paket dan seluruh bank soal</option>
            {packages.map((p) => (
              <option key={p.id} value={p.id}>
                Hanya paket: {p.title}
              </option>
            ))}
          </select>
        </Field>
        <button type="button" onClick={() => run(null)} disabled={pending} className={buttonClass.secondary}>
          {pending ? "Memproses…" : "Periksa"}
        </button>
      </div>

      {error && <Notice tone="error">{error}</Notice>}
      {done && <Notice tone="success">{done}</Notice>}
      {empty && <Notice tone="info">Tidak ada soal yang perlu dihapus.</Notice>}

      {report && !empty && (
        <form
          className="space-y-3 border-t border-slate-100 pt-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (onHold && typed === CONFIRM) run(report);
          }}
        >
          <p className="text-sm font-medium text-slate-800">Yang akan terjadi: {summary(report)}.</p>
          {onHold ? (
            <>
              <Field label={`Ketik ${CONFIRM} untuk melanjutkan`} htmlFor="clear-confirm">
                <input
                  id="clear-confirm"
                  value={typed}
                  autoComplete="off"
                  onChange={(e) => setTyped(e.target.value)}
                  className={`${inputClass} max-w-xs`}
                />
              </Field>
              <button type="submit" disabled={pending || typed !== CONFIRM} className={buttonClass.danger}>
                {scope ? "Hapus semua soal di paket ini" : "Hapus seluruh bank soal"}
              </button>
            </>
          ) : (
            <Notice tone="info">
              Klik <strong>Hold Semua Tryout</strong> di atas dulu, agar tidak ada peserta yang memulai ujian saat soalnya kosong.
            </Notice>
          )}
        </form>
      )}
    </Card>
  );
}

function summary(r: ClearReport): string {
  const n = (v: number) => v.toLocaleString("id-ID");
  const parts = [`${n(r.packages)} paket dikosongkan`, `${n(r.deleted)} soal dihapus permanen`];
  if (r.archived) parts.push(`${n(r.archived)} soal dinonaktifkan karena pernah dikerjakan peserta`);
  if (r.shared) parts.push(`${n(r.shared)} soal tetap ada karena dipakai paket lain`);
  return parts.join(", ");
}
