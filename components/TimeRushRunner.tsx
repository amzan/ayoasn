"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { evaluateTimeRush, startTimeRush } from "@/app/time-rush/actions";
import { RichText } from "@/components/exam/RichText";
import { WhatsAppChannelCta } from "@/components/WhatsAppChannelCta";
import {
  TIME_RUSH_MS,
  TIME_RUSH_SECONDS,
  type TimeRushAnswerInput,
  type TimeRushConfig,
  type TimeRushEvaluation,
  type TimeRushQuestion,
} from "@/lib/time-rush";

type Phase = "briefing" | "loading" | "running" | "submitting" | "done";

const nowMs = () => performance.now();

export function TimeRushRunner({ config }: { config: TimeRushConfig }) {
  const [phase, setPhase] = useState<Phase>("briefing");
  const [error, setError] = useState<string | null>(null);
  const [needLogin, setNeedLogin] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [questions, setQuestions] = useState<TimeRushQuestion[]>([]);
  const [index, setIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [answerElapsedMs, setAnswerElapsedMs] = useState<number | null>(null);
  const [remainingMs, setRemainingMs] = useState(TIME_RUSH_MS);
  const [evaluation, setEvaluation] = useState<TimeRushEvaluation | null>(null);

  const answersRef = useRef<TimeRushAnswerInput[]>([]);
  const questionStartRef = useRef<number>(0);
  const advancingRef = useRef<boolean>(false);
  const selectedOptionRef = useRef<string | null>(null);
  const answerElapsedMsRef = useRef<number | null>(null);
  const advanceRef = useRef<(timedOut: boolean) => Promise<void>>(async () => {});

  const handleSelectOption = (optionId: string) => {
    const pickedAt = Math.max(100, Math.min(TIME_RUSH_MS, nowMs() - questionStartRef.current));
    selectedOptionRef.current = optionId;
    answerElapsedMsRef.current = pickedAt;
    setSelectedOption(optionId);
    setAnswerElapsedMs(pickedAt);
  };

  const handleStart = async () => {
    setError(null);
    setNeedLogin(false);
    setPhase("loading");
    const res = await startTimeRush(config.subtest);
    if (!res.ok) {
      setError(res.message);
      setNeedLogin(Boolean(res.needLogin));
      setPhase("briefing");
      return;
    }
    answersRef.current = [];
    selectedOptionRef.current = null;
    answerElapsedMsRef.current = null;
    setSessionId(res.sessionId);
    setQuestions(res.questions);
    setIndex(0);
    setSelectedOption(null);
    setAnswerElapsedMs(null);
    setRemainingMs(TIME_RUSH_MS);
    advancingRef.current = false;
    questionStartRef.current = performance.now();
    setPhase("running");
  };

  const advance = useCallback(
    async (timedOut: boolean) => {
      if (advancingRef.current || phase !== "running") return;
      const currentQ = questions[index];
      if (!currentQ) return;
      advancingRef.current = true;

      const optId = selectedOptionRef.current;
      const elapsedMs =
        optId && answerElapsedMsRef.current !== null
          ? answerElapsedMsRef.current
          : timedOut
            ? TIME_RUSH_MS
            : Math.max(100, Math.min(TIME_RUSH_MS, nowMs() - questionStartRef.current));

      const nextAnswers = [
        ...answersRef.current,
        { questionId: currentQ.id, optionId: optId, elapsedMs },
      ];
      answersRef.current = nextAnswers;

      const nextIndex = index + 1;
      if (nextIndex < questions.length) {
        selectedOptionRef.current = null;
        answerElapsedMsRef.current = null;
        setIndex(nextIndex);
        setSelectedOption(null);
        setAnswerElapsedMs(null);
        setRemainingMs(TIME_RUSH_MS);
        questionStartRef.current = nowMs();
        advancingRef.current = false;
        return;
      }

      setPhase("submitting");
      const res = await evaluateTimeRush(config.subtest, sessionId ?? "", nextAnswers);
      if (!res.ok) {
        setError(res.message);
        setNeedLogin(Boolean(res.needLogin));
        setPhase("briefing");
        advancingRef.current = false;
        return;
      }
      setEvaluation(res.result);
      setPhase("done");
      advancingRef.current = false;
    },
    [config.subtest, index, phase, questions, sessionId],
  );

  useEffect(() => {
    advanceRef.current = advance;
  }, [advance]);

  useEffect(() => {
    if (phase !== "running") return;
    questionStartRef.current = performance.now();
    const id = setInterval(() => {
      const elapsed = performance.now() - questionStartRef.current;
      const left = Math.max(0, TIME_RUSH_MS - elapsed);
      setRemainingMs(left);
      if (left <= 0) {
        clearInterval(id);
        void advanceRef.current(true);
      }
    }, 100);
    return () => clearInterval(id);
  }, [phase, index]);

  if (phase === "briefing" || phase === "loading") {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-accent-400 px-3 py-1 text-xs font-extrabold text-brand-950">
            Berpacu dengan Waktu
          </span>
          <span className="rounded-full bg-brand-50 px-3 py-1 text-xs font-bold text-brand-700">
            {config.subtest} · {config.questionCount} Soal
          </span>
        </div>

        <h1 className="mt-4 text-2xl font-extrabold text-slate-900 sm:text-3xl">
          Latihan Time Rush — {config.title}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          Simulasi ini dirancang untuk melatih kesiapan mental, fokus, dan kecepatan pengambilan keputusan ketika
          berpacu dengan waktu.
        </p>

        {config.needsPaperPen && (
          <div className="mt-5 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
            <p className="font-bold">Siapkan Kertas &amp; Pena Terlebih Dahulu</p>
            <p className="mt-1 text-amber-900">
              Pada tes TIU, kamu akan menghadapi soal hitungan cepat dan logika. Pastikan kertas coretan dan pena sudah
              siap sebelum menekan tombol mulai.
            </p>
          </div>
        )}

        <div className="mt-5 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
          <h2 className="font-bold text-slate-900">Aturan Latihan &amp; Penilaian</h2>
          <ul className="space-y-2">
            <li className="flex gap-2">
              <span aria-hidden className="font-bold text-brand-600">1.</span>
              <span>
                Terdapat <strong>{config.questionCount} butir soal</strong>, masing-masing diberi waktu{" "}
                <strong>{TIME_RUSH_SECONDS.toLocaleString("id-ID")} detik</strong>.
              </span>
            </li>
            <li className="flex gap-2">
              <span aria-hidden className="font-bold text-brand-600">2.</span>
              <span>
                Saat timer 1 soal habis, sistem <strong>otomatis berpindah ke soal berikutnya</strong> dan tidak bisa
                kembali ke soal sebelumnya.
              </span>
            </li>
            <li className="flex gap-2">
              <span aria-hidden className="font-bold text-brand-600">3.</span>
              <span>
                <strong>Wajib nilai sempurna</strong> di setiap kali menjawab:{" "}
                {config.subtest === "TKP"
                  ? "harus memilih opsi dengan bobot tertinggi (5 poin)."
                  : "jawaban harus benar penuh (5 poin)."}
              </span>
            </li>
            <li className="flex gap-2">
              <span aria-hidden className="font-bold text-brand-600">4.</span>
              <span>
                Evaluasi akhir menampilkan <strong>waktu rata-rata menjawab per soal</strong> dan{" "}
                <strong>persentase ketepatan menjawab sempurna</strong>.
              </span>
            </li>
          </ul>
        </div>

        {error && (
          <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
            {needLogin && (
              <>
                {" "}
                <Link
                  href={`/login?next=${encodeURIComponent(`/time-rush/${config.slug}`)}`}
                  className="font-semibold underline"
                >
                  Masuk sekarang
                </Link>
              </>
            )}
          </p>
        )}

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={phase === "loading"}
            onClick={handleStart}
            className="rounded-xl bg-brand-600 px-6 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-brand-700 disabled:opacity-60"
          >
            {phase === "loading" ? "Menyiapkan soal…" : "Saya Siap, Mulai Sekarang"}
          </button>
          <Link
            href="/#time-rush"
            className="rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Pilih tes lain
          </Link>
        </div>
      </div>
    );
  }

  if (phase === "submitting") {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <p className="text-base font-bold text-slate-900">Menghitung evaluasi kecepatan &amp; ketepatan…</p>
        <p className="mt-1 text-sm text-slate-500">Mohon tunggu sebentar.</p>
      </div>
    );
  }

  if (phase === "done" && evaluation) {
    const fmt = (n: number) => n.toLocaleString("id-ID", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <span className="inline-block rounded-full bg-brand-50 px-3 py-1 text-xs font-bold text-brand-700">
            Evaluasi Latihan Time Rush · {evaluation.subtest}
          </span>
          <h1 className="mt-3 text-2xl font-extrabold text-slate-900">Hasil Berpacu dengan Waktu</h1>
          <p className="mt-1 text-sm text-slate-600">
            Ringkasan kecepatan dan ketepatan nilai sempurna dari {evaluation.totalQuestions} soal yang dikerjakan.
          </p>

          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            <div className="rounded-2xl border border-brand-200 bg-brand-50/70 p-5">
              <p className="text-xs font-semibold tracking-wide text-brand-700 uppercase">
                Waktu Rata-Rata per Soal
              </p>
              <p className="mt-2 text-3xl font-extrabold tabular-nums text-brand-950">
                {fmt(evaluation.avgSeconds)} <span className="text-base font-semibold">detik</span>
              </p>
              <p className="mt-1 text-xs text-slate-600">
                Batas per soal: {fmt(TIME_RUSH_SECONDS)} detik · Total waktu: {fmt(evaluation.totalSeconds)} detik
              </p>
            </div>

            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5">
              <p className="text-xs font-semibold tracking-wide text-emerald-700 uppercase">
                Ketepatan Menjawab Sempurna
              </p>
              <p className="mt-2 text-3xl font-extrabold tabular-nums text-emerald-950">
                {evaluation.accuracyPercent}%
              </p>
              <p className="mt-1 text-xs text-slate-600">
                {evaluation.perfectCount} dari {evaluation.totalQuestions} soal bernilai sempurna (5 poin)
              </p>
            </div>
          </div>

          <div className="mt-6">
            <h2 className="text-sm font-bold text-slate-800">Catatan Waktu &amp; Ketepatan Tiap Soal</h2>
            <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {evaluation.items.map((item) => (
                <li
                  key={item.number}
                  className={`flex items-center justify-between rounded-lg border px-3 py-2 text-xs ${
                    item.perfect
                      ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                      : "border-slate-200 bg-slate-50 text-slate-600"
                  }`}
                >
                  <span className="font-bold">#{item.number}</span>
                  <span className="tabular-nums">{fmt(item.elapsedMs / 1000)} dtk</span>
                  <span aria-label={item.perfect ? "Sempurna" : "Belum sempurna"} className="font-bold">
                    {item.perfect ? "✓" : "✕"}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-7 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={handleStart}
              className="rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-brand-700"
            >
              Ulangi Latihan {config.subtest}
            </button>
            <Link
              href="/#time-rush"
              className="rounded-xl border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Kembali ke Beranda
            </Link>
          </div>
        </div>

        <WhatsAppChannelCta />
      </div>
    );
  }

  const currentQ = questions[index];
  if (!currentQ) return null;

  const pctLeft = Math.max(0, Math.min(100, (remainingMs / TIME_RUSH_MS) * 100));
  const secondsLeft = (remainingMs / 1000).toLocaleString("id-ID", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  const urgent = remainingMs <= 10_000;
  const critical = remainingMs <= 5_000;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold tracking-wide text-brand-700 uppercase">
              Time Rush · {config.subtest}
            </p>
            <p className="text-sm font-bold text-slate-900">
              Soal {index + 1} dari {questions.length}
            </p>
          </div>
          <div
            className={`rounded-xl px-3.5 py-2 text-right tabular-nums ${
              critical
                ? "animate-pulse bg-red-600 text-white"
                : urgent
                  ? "bg-amber-100 text-amber-900"
                  : "bg-brand-50 text-brand-900"
            }`}
          >
            <p className="text-[10px] font-semibold uppercase opacity-80">Sisa waktu soal</p>
            <p className="text-lg leading-tight font-extrabold">{secondsLeft} detik</p>
          </div>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100" aria-hidden>
          <div
            className={`h-full transition-[width] duration-100 ${
              critical ? "bg-red-600" : urgent ? "bg-amber-500" : "bg-brand-600"
            }`}
            style={{ width: `${pctLeft}%` }}
          />
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <RichText text={currentQ.body} className="text-base leading-relaxed text-slate-900" />
        {currentQ.image_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={currentQ.image_url}
            alt={`Ilustrasi soal ${index + 1}`}
            className="mt-4 max-h-72 rounded-lg border border-slate-200 object-contain"
          />
        )}

        <div className="mt-6 space-y-2.5" role="radiogroup" aria-label={`Pilihan jawaban soal ${index + 1}`}>
          {currentQ.options.map((opt) => {
            const active = selectedOption === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => handleSelectOption(opt.id)}
                className={`flex w-full items-start gap-3 rounded-xl border p-3.5 text-left transition ${
                  active
                    ? "border-brand-600 bg-brand-50 ring-2 ring-brand-200"
                    : "border-slate-200 bg-white hover:border-brand-300 hover:bg-slate-50"
                }`}
              >
                <span
                  className={`grid size-7 shrink-0 place-items-center rounded-lg text-xs font-extrabold ${
                    active ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-700"
                  }`}
                >
                  {opt.label}
                </span>
                <div className="min-w-0 flex-1 pt-0.5 text-sm text-slate-800">
                  <RichText text={opt.body} />
                  {opt.image_url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={opt.image_url}
                      alt={`Gambar opsi ${opt.label}`}
                      className="mt-2 max-h-40 rounded border border-slate-200 object-contain"
                    />
                  )}
                </div>
              </button>
            );
          })}
        </div>

        <div className="mt-6 flex items-center justify-between gap-4 border-t border-slate-100 pt-4">
          <p className="text-xs text-slate-500">
            {answerElapsedMs !== null ? (
              <span className="font-semibold text-brand-700">
                Jawaban dicatat pada detik ke-
                {(answerElapsedMs / 1000).toLocaleString("id-ID", {
                  minimumFractionDigits: 1,
                  maximumFractionDigits: 1,
                })}
                . Timer tetap berjalan.
              </span>
            ) : (
              "Soal otomatis berpindah saat timer habis."
            )}
          </p>
          <button
            type="button"
            onClick={() => void advance(false)}
            className="rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-brand-700"
          >
            {index + 1 >= questions.length ? "Selesai & Lihat Evaluasi" : "Soal Berikutnya →"}
          </button>
        </div>
      </div>
    </div>
  );
}
