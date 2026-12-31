"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createAnswerSync, type Answer, type SyncState } from "@/lib/exam/answer-sync";
import type { ExamPayload, SaveAnswerResult } from "@/lib/exam/types";
import { createClient } from "@/lib/supabase/client";
import { markJustFinished } from "./PassConfetti";
import { useLockdown } from "./useLockdown";

/** Teks soal & opsi yang sudah dirender di server (rumus KaTeX tidak perlu dikirim ke browser). */
export interface RenderedQuestion {
  body: React.ReactNode;
  options: React.ReactNode[];
}

const pad = (n: number) => String(n).padStart(2, "0");
function formatClock(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  return `${h > 0 ? `${h}:` : ""}${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

export function ExamClient({
  payload,
  rendered,
  practice = false,
  preview,
}: {
  payload: ExamPayload;
  rendered: RenderedQuestion[];
  /** Latihan Materi: tanpa timer & tanpa lock-down. */
  practice?: boolean;
  /** Pratinjau admin: timer diam, tanpa lock-down, dan tidak ada yang dikirim ke server. */
  preview?: {
    notes: string[];
    keys: { labels: Record<string, string>; best: string[]; explanation: React.ReactNode }[];
    exitHref: string;
  };
}) {
  const router = useRouter();
  const { attempt, questions } = payload;
  const resultHref = `/hasil/${attempt.id}`;

  const [current, setCurrent] = useState(0);
  const [answers, setAnswers] = useState<Record<string, Answer>>(() =>
    Object.fromEntries(questions.map((q) => [q.id, { optionId: q.answer, doubtful: q.doubtful }])),
  );
  const [sync, setSync] = useState<SyncState>({ pending: 0, failed: false, closed: false });
  const isPreview = Boolean(preview);
  const [remaining, setRemaining] = useState<number | null>(preview ? (attempt.duration_minutes ?? 0) * 60_000 : null);
  const [showKey, setShowKey] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const finishing = useRef(false);
  const lock = useLockdown(attempt.id, !practice && !isPreview);

  // Selisih jam server - jam perangkat; waktu tersisa selalu dihitung dari jam server.
  const offset = useRef(0);
  useEffect(() => {
    offset.current = Date.parse(attempt.server_now!) - Date.now();
  }, [attempt.server_now]);

  const supabase = useMemo(() => createClient(), []);
  // Dibuat di effect (bukan saat render) karena pengirimnya memakai ref jam server.
  const syncer = useRef<ReturnType<typeof createAnswerSync> | null>(null);
  useEffect(() => {
    if (isPreview) return;
    syncer.current = createAnswerSync(async (questionId, a) => {
      const { data, error } = await supabase.rpc("save_answer", {
        p_attempt_id: attempt.id,
        p_question_id: questionId,
        p_option_id: a.optionId,
        p_is_doubtful: a.doubtful,
      });
      // P0001 = ditolak server (data tidak valid) -> jangan diulang; selain itu gangguan jaringan/sesi.
      if (error) return error.code === "P0001" ? "ok" : "retry";
      const res = data as SaveAnswerResult;
      offset.current = Date.parse(res.server_now) - Date.now();
      return res.ok ? "ok" : "closed";
    }, setSync);
  }, [supabase, attempt.id, isPreview]);
  const pending = () => syncer.current?.pending() ?? 0;

  const finish = useCallback(
    async (auto: boolean) => {
      if (finishing.current) return;
      finishing.current = true;
      setSubmitting(true);
      setSubmitError(null);
      await syncer.current?.flush();
      if (!auto && pending() > 0) {
        finishing.current = false;
        setSubmitting(false);
        setSubmitError("Beberapa jawaban belum tersimpan. Periksa koneksi internet, lalu coba lagi.");
        return;
      }
      const { error } = await supabase.rpc("submit_attempt", { p_attempt_id: attempt.id });
      if (error && error.code !== "P0001") {
        finishing.current = false;
        setSubmitting(false);
        setSubmitError("Gagal mengirim. Periksa koneksi internet, lalu coba lagi.");
        return;
      }
      markJustFinished(attempt.id);
      router.replace(resultHref);
    },
    [supabase, attempt.id, router, resultHref],
  );

  // Hitung mundur + kirim otomatis saat waktu habis.
  useEffect(() => {
    if (isPreview) return;
    const deadline = Date.parse(attempt.deadline_at!);
    const tick = () => {
      const left = deadline - (Date.now() + offset.current);
      setRemaining(left);
      if (left <= 0) void finish(true);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [attempt.deadline_at, finish, isPreview]);

  // Server menutup ujian (waktu habis dihitung server) → ke halaman hasil.
  useEffect(() => {
    if (!sync.closed) return;
    markJustFinished(attempt.id);
    router.replace(resultHref);
  }, [sync.closed, attempt.id, router, resultHref]);

  // Coba kirim ulang jawaban yang tertunda.
  useEffect(() => {
    const retry = () => {
      if (pending() > 0) void syncer.current?.flush();
    };
    const id = setInterval(retry, 5000);
    window.addEventListener("online", retry);
    return () => {
      clearInterval(id);
      window.removeEventListener("online", retry);
    };
  }, []);

  // Peringatan bila menutup tab saat masih ada jawaban yang belum terkirim.
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (pending() > 0) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  const q = questions[current];
  const a = answers[q.id];
  const key = showKey ? preview?.keys[current] : undefined;

  function update(questionId: string, next: Answer) {
    setAnswers((prev) => ({ ...prev, [questionId]: next }));
    void syncer.current?.set(questionId, next);
  }

  function go(index: number) {
    setCurrent(Math.max(0, Math.min(questions.length - 1, index)));
    setPanelOpen(false);
    window.scrollTo({ top: 0 });
  }

  const answered = questions.filter((x) => answers[x.id].optionId).length;
  const doubtful = questions.filter((x) => answers[x.id].doubtful).length;
  const low = !preview && remaining !== null && remaining < 5 * 60 * 1000;

  const saveLabel = preview
    ? ["Pratinjau admin: jawaban tidak disimpan.", ...preview.notes].join(" ")
    : sync.failed
      ? "Gagal menyimpan — mencoba lagi…"
      : sync.pending > 0
        ? "Menyimpan…"
        : "Semua jawaban tersimpan";

  return (
    <div className="flex min-h-dvh flex-col bg-slate-100">
      <header className="sticky top-0 z-30 bg-brand-700 text-white shadow">
        <div className="flex h-14 w-full items-center gap-3 px-4">
          <p className="min-w-0 flex-1 truncate text-sm font-semibold">{attempt.package.title}</p>
          {lock.choice === "on" && (
            <span
              title={`Mode lock-down aktif · ${lock.violations} kali keluar dari layar ujian`}
              className="hidden items-center gap-1 rounded-lg bg-white/15 px-2 py-1 text-xs font-semibold sm:inline-flex"
            >
              <LockIcon className="size-3.5" />
              Lock-down{lock.violations > 0 && <span className="rounded bg-red-500 px-1">{lock.violations}</span>}
            </span>
          )}
          {preview && (
            <>
              <span className="hidden rounded-lg bg-accent-400 px-2 py-1 text-xs font-semibold text-slate-900 sm:inline">Pratinjau</span>
              <Link href={preview.exitHref} className="rounded-lg bg-white/15 px-3 py-1.5 text-sm font-medium">
                Keluar
              </Link>
            </>
          )}
          {practice ? (
            <span className="rounded-lg bg-white/15 px-3 py-1 text-xs font-semibold">Latihan · tanpa timer</span>
          ) : (
            <div
              role="timer"
              aria-label={preview ? "Durasi ujian" : "Sisa waktu"}
              title={preview ? "Timer tidak berjalan di pratinjau" : undefined}
              className={`rounded-lg px-3 py-1 font-mono text-2xl font-bold tabular-nums ${
                low ? "animate-pulse bg-red-500" : "bg-white/15"
              }`}
            >
              {remaining === null ? "--:--" : formatClock(remaining)}
            </div>
          )}
          <button
            type="button"
            onClick={() => setPanelOpen((v) => !v)}
            aria-expanded={panelOpen}
            aria-controls="panel-soal"
            className="rounded-lg bg-white/15 px-3 py-1.5 text-sm font-medium lg:hidden"
          >
            Daftar soal
          </button>
        </div>
      </header>

      <div className="grid w-full flex-1 gap-4 p-4 lg:grid-cols-[1fr_320px]">
        <main className="min-w-0">
          <article className="rounded-2xl bg-white p-4 shadow-sm sm:p-6" aria-labelledby="judul-soal">
            <div className="mb-4 flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <h1 id="judul-soal" className="text-lg font-bold text-slate-900">
                Soal No. {q.no}
              </h1>
              {a.doubtful && (
                <span className="rounded-full bg-accent-400 px-2 py-0.5 text-xs font-semibold text-slate-900">Ragu-ragu</span>
              )}
            </div>

            <div className="text-lg leading-relaxed text-slate-900 sm:text-xl">{rendered[current].body}</div>
            {q.image_url && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={q.image_url} alt={`Gambar soal nomor ${q.no}`} className="mt-4 max-h-96 max-w-full rounded-lg border" />
            )}

            <fieldset className="mt-6">
              <legend className="sr-only">Pilihan jawaban soal nomor {q.no}</legend>
              <div className="space-y-2">
                {q.options.map((o, i) => {
                  const checked = a.optionId === o.id;
                  return (
                    <label
                      key={o.id}
                      className={`flex cursor-pointer items-start gap-3 rounded-xl border-2 p-3 transition-colors ${
                        key?.best.includes(o.id)
                          ? "border-emerald-500 bg-emerald-50"
                          : checked
                            ? "border-brand-600 bg-brand-50"
                            : "border-slate-200 hover:border-brand-300"
                      }`}
                    >
                      <input
                        type="radio"
                        name={`soal-${q.id}`}
                        value={o.id}
                        checked={checked}
                        onChange={() => update(q.id, { ...a, optionId: o.id })}
                        className="sr-only"
                      />
                      <span
                        className={`grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold ${
                          checked ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-700"
                        }`}
                        aria-hidden
                      >
                        {o.label}
                      </span>
                      <span className="min-w-0 flex-1 pt-1 text-lg text-slate-800">
                        {rendered[current].options[i]}
                        {o.image_url && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={o.image_url} alt={`Gambar opsi ${o.label}`} className="mt-2 max-h-40 rounded border" />
                        )}
                      </span>
                      {key?.labels[o.id] && (
                        <span
                          className={`mt-1.5 shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${
                            key.best.includes(o.id) ? "bg-emerald-600 text-white" : "bg-slate-200 text-slate-700"
                          }`}
                        >
                          {key.labels[o.id]}
                        </span>
                      )}
                    </label>
                  );
                })}
              </div>
            </fieldset>
            {a.optionId && (
              <button
                type="button"
                onClick={() => update(q.id, { ...a, optionId: null })}
                className="mt-3 text-sm text-slate-500 underline hover:text-slate-700"
              >
                Kosongkan jawaban
              </button>
            )}
            {preview && (
              <div className="mt-5 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setShowKey((v) => !v)}
                  aria-pressed={showKey}
                  className="rounded-lg border border-emerald-600 px-4 py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-50"
                >
                  {showKey ? "Sembunyikan kunci" : "Tampilkan kunci"}
                </button>
                {key && (
                  <div className="mt-3 rounded-xl bg-slate-50 p-4">
                    <h2 className="text-sm font-bold text-slate-900">Pembahasan</h2>
                    <div className="mt-1 text-slate-800">{key.explanation ?? "Belum ada pembahasan."}</div>
                  </div>
                )}
              </div>
            )}
          </article>

          <nav className="mt-4 grid grid-cols-3 gap-2" aria-label="Navigasi soal">
            <button
              type="button"
              onClick={() => go(current - 1)}
              disabled={current === 0}
              className="rounded-xl bg-white px-3 py-3 text-sm font-semibold text-slate-700 shadow-sm disabled:opacity-40"
            >
              ← Sebelumnya
            </button>
            <button
              type="button"
              onClick={() => update(q.id, { ...a, doubtful: !a.doubtful })}
              aria-pressed={a.doubtful}
              className={`rounded-xl px-3 py-3 text-sm font-semibold shadow-sm ${
                a.doubtful ? "bg-accent-400 text-slate-900" : "bg-accent-100 text-slate-800"
              }`}
            >
              Ragu-ragu
            </button>
            {current < questions.length - 1 ? (
              <button
                type="button"
                onClick={() => go(current + 1)}
                className="rounded-xl bg-brand-600 px-3 py-3 text-sm font-semibold text-white shadow-sm"
              >
                Selanjutnya →
              </button>
            ) : (
              <button
                type="button"
                onClick={() => dialogRef.current?.showModal()}
                className="rounded-xl bg-emerald-600 px-3 py-3 text-sm font-semibold text-white shadow-sm"
              >
                Selesai
              </button>
            )}
          </nav>
        </main>

        <aside
          id="panel-soal"
          className={`${panelOpen ? "fixed inset-x-0 top-14 bottom-0 z-20 overflow-y-auto" : "hidden"} bg-slate-100 p-4 lg:static lg:block lg:p-0`}
        >
          <div className="rounded-2xl bg-white p-4 shadow-sm">
            <p
              role="status"
              className={`mb-3 text-xs font-medium ${sync.failed ? "text-red-600" : "text-slate-500"}`}
            >
              {saveLabel}
            </p>
            <ul className="mb-4 grid grid-cols-3 gap-1 text-[11px] text-slate-600">
              <li className="flex items-center gap-1">
                <span className="size-3 rounded bg-emerald-500" /> Dijawab
              </li>
              <li className="flex items-center gap-1">
                <span className="size-3 rounded bg-accent-400" /> Ragu-ragu
              </li>
              <li className="flex items-center gap-1">
                <span className="size-3 rounded border border-slate-300 bg-white" /> Kosong
              </li>
            </ul>
            <div className="mb-4 grid grid-cols-6 gap-1.5 sm:grid-cols-10 lg:grid-cols-6">
              {questions.map((x) => {
                const st = answers[x.id];
                const idx = x.no - 1;
                const color = st.doubtful
                  ? "bg-accent-400 text-slate-900 border-accent-400"
                  : st.optionId
                    ? "bg-emerald-500 text-white border-emerald-500"
                    : "bg-white text-slate-700 border-slate-300";
                return (
                  <button
                    key={x.id}
                    type="button"
                    onClick={() => go(idx)}
                    aria-current={idx === current ? "true" : undefined}
                    aria-label={`Soal ${x.no}${st.optionId ? ", dijawab" : ", kosong"}${st.doubtful ? ", ragu-ragu" : ""}`}
                    className={`h-9 rounded-md border text-xs font-semibold tabular-nums ${color} ${
                      idx === current ? "ring-2 ring-brand-600 ring-offset-1" : ""
                    }`}
                  >
                    {x.no}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => dialogRef.current?.showModal()}
              className="w-full rounded-xl bg-emerald-600 py-3 text-sm font-semibold text-white"
            >
              Selesai ujian
            </button>
          </div>
        </aside>
      </div>

      {lock.choice === "unset" && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/60 p-4">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="judul-lockdown"
            aria-describedby="isi-lockdown"
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
          >
            <p className="grid size-12 place-items-center rounded-full bg-brand-50 text-brand-700">
              <LockIcon className="size-6" />
            </p>
            <h2 id="judul-lockdown" className="mt-4 text-lg font-bold">
              Mode lock-down
            </h2>
            <p id="isi-lockdown" className="mt-2 text-sm text-slate-600">
              Tes CAT dari BKN mengaktifkan sistem lock-down. Selama tes berlangsung peserta tidak boleh membuka aplikasi
              lain di perangkat. Ingin mengaktifkan mode lock-down?
            </p>
            <div className="mt-6 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void lock.choose(false)}
                className="rounded-lg border border-slate-300 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Tidak
              </button>
              <button
                type="button"
                autoFocus
                onClick={() => void lock.choose(true)}
                className="rounded-lg bg-brand-600 py-2.5 text-sm font-semibold text-white hover:bg-brand-700"
              >
                Ya
              </button>
            </div>
          </div>
        </div>
      )}

      {lock.away && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-brand-900 p-4 text-white">
          <div role="alertdialog" aria-modal="true" aria-labelledby="judul-keluar" className="max-w-md text-center">
            <p className="mx-auto grid size-14 place-items-center rounded-full bg-white/10">
              <LockIcon className="size-7" />
            </p>
            <h2 id="judul-keluar" className="mt-4 text-xl font-bold">
              {lock.violations > 0 ? "Kamu keluar dari layar ujian" : "Mode lock-down aktif"}
            </h2>
            <p className="mt-2 text-sm text-white/80">
              {lock.violations > 0
                ? `Tercatat ${lock.violations} kali keluar dari layar ujian. Pada tes CAT BKN, peserta tidak boleh membuka aplikasi lain selama tes.`
                : "Lanjutkan ujian dalam mode layar penuh."}{" "}
              Waktu ujian tetap berjalan.
            </p>
            <button
              type="button"
              autoFocus
              onClick={() => void lock.resume()}
              className="mt-6 w-full rounded-lg bg-accent-400 py-3 font-bold text-brand-900 hover:bg-accent-300"
            >
              Kembali ke ujian
            </button>
          </div>
        </div>
      )}

      <dialog
        ref={dialogRef}
        aria-labelledby="judul-selesai"
        className="m-auto w-[min(26rem,calc(100%-2rem))] rounded-2xl p-6 shadow-xl backdrop:bg-slate-900/50"
      >
        <h2 id="judul-selesai" className="text-lg font-bold">
          {preview ? "Tutup pratinjau?" : "Selesaikan ujian?"}
        </h2>
        <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-lg bg-emerald-50 p-2">
            <dt className="text-xs text-slate-600">Dijawab</dt>
            <dd className="text-xl font-bold tabular-nums">{answered}</dd>
          </div>
          <div className="rounded-lg bg-accent-50 p-2">
            <dt className="text-xs text-slate-600">Ragu-ragu</dt>
            <dd className="text-xl font-bold tabular-nums">{doubtful}</dd>
          </div>
          <div className="rounded-lg bg-slate-50 p-2">
            <dt className="text-xs text-slate-600">Kosong</dt>
            <dd className="text-xl font-bold tabular-nums">{questions.length - answered}</dd>
          </div>
        </dl>
        <p className="mt-4 text-sm text-slate-600">
          {preview ? "Jawaban di pratinjau tidak disimpan dan tidak dinilai." : "Setelah selesai, jawaban tidak bisa diubah lagi."}
        </p>
        {submitError && (
          <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {submitError}
          </p>
        )}
        <div className="mt-6 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            disabled={submitting}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium"
          >
            Kembali
          </button>
          <button
            type="button"
            onClick={() => (preview ? router.push(preview.exitHref) : void finish(false))}
            disabled={submitting}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
          >
            {submitting ? "Mengirim…" : preview ? "Ya, tutup" : "Ya, selesai"}
          </button>
        </div>
      </dialog>
    </div>
  );
}

function LockIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className={className} aria-hidden>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path strokeLinecap="round" d="M8 11V7a4 4 0 1 1 8 0v4" />
    </svg>
  );
}
