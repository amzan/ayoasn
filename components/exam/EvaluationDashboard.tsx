"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { type Evaluation, LEVEL_LABEL, type Level, type TopicStat } from "@/lib/exam/evaluation";
import { GENERAL_TIPS, tipsFor } from "@/lib/exam/study-tips";
import type { Subtest } from "@/lib/exam/types";

const LEVEL_STYLE: Record<Level, { chip: string; bar: string; dot: string }> = {
  lemah: { chip: "bg-red-100 text-red-700", bar: "bg-red-500", dot: "bg-red-500" },
  sedang: { chip: "bg-amber-100 text-amber-800", bar: "bg-amber-500", dot: "bg-amber-500" },
  kuat: { chip: "bg-emerald-100 text-emerald-800", bar: "bg-emerald-500", dot: "bg-emerald-500" },
  belum: { chip: "bg-slate-200 text-slate-700", bar: "bg-slate-400", dot: "bg-slate-400" },
};
const SUBTESTS: Subtest[] = ["TWK", "TIU", "TKP"];
const TONE = {
  good: { box: "border-emerald-200 bg-emerald-50", icon: "✓", iconCls: "bg-emerald-500" },
  warn: { box: "border-amber-200 bg-amber-50", icon: "!", iconCls: "bg-amber-500" },
  info: { box: "border-brand-200 bg-brand-50", icon: "i", iconCls: "bg-brand-500" },
};

const pct = (x: number) => `${Math.round(x * 100)}%`;
const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

interface Props {
  attemptId: string;
  packageTitle: string;
  packageSlug: string;
  submittedAt: string;
  scoreTotal: number;
  maxTotal: number;
  passed: boolean;
  /** Latihan Materi: tanpa label lulus/ambang; "ulangi" kembali ke dashboard. */
  practice?: boolean;
  evaluation: Evaluation;
}

export function EvaluationDashboard(p: Props) {
  const ev = p.evaluation;
  const [subtest, setSubtest] = useState<Subtest | "all">("all");
  const [level, setLevel] = useState<Level | "all">("all");
  const [open, setOpen] = useState<string | null>(ev.priorities[0]?.key ?? null);
  const [done, setDone] = useState<string[]>([]);
  const storageKey = `evaluasi:${p.attemptId}`;

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
      // eslint-disable-next-line react-hooks/set-state-in-effect -- baca localStorage hanya setelah hidrasi
      if (Array.isArray(saved)) setDone(saved.filter((x) => typeof x === "string"));
    } catch {}
  }, [storageKey]);

  const toggleDone = (key: string) => {
    setDone((d) => {
      const next = d.includes(key) ? d.filter((k) => k !== key) : [...d, key];
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const shown = useMemo(
    () => ev.topics.filter((t) => (subtest === "all" || t.subtest === subtest) && (level === "all" || t.level === level)),
    [ev.topics, subtest, level],
  );
  const planDone = ev.priorities.filter((t) => done.includes(t.key)).length;
  // Kartu "Belum dikerjakan" hanya muncul bila ada topik yang seluruh soalnya kosong.
  const levels: Level[] = ev.counts.belum > 0 ? ["lemah", "sedang", "kuat", "belum"] : ["lemah", "sedang", "kuat"];

  const focusTopic = (t: TopicStat) => {
    setSubtest("all");
    setLevel("all");
    setOpen(t.key);
    requestAnimationFrame(() => document.getElementById(`topik-${t.key}`)?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  return (
    <div className="space-y-5">
      {/* Ringkasan */}
      <section className="rounded-2xl bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-brand-600">Evaluasi Belajarku</p>
            <h1 className="mt-1 text-xl font-bold text-slate-900 sm:text-2xl">{p.packageTitle}</h1>
            <p className="mt-1 text-xs text-slate-500">
              Dikerjakan{" "}
              {new Date(p.submittedAt).toLocaleString("id-ID", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Jakarta" })}{" "}
              WIB
            </p>
          </div>
          <div className="text-right">
            <p className="text-3xl font-bold tabular-nums">
              {p.scoreTotal}
              <span className="text-sm font-normal text-slate-500"> / {p.maxTotal}</span>
            </p>
            {!p.practice && (
              <p className={`text-xs font-semibold ${p.passed ? "text-emerald-700" : "text-red-600"}`}>
                {p.passed ? "Lulus ambang batas" : "Belum lulus ambang batas"}
              </p>
            )}
            {ev.totalDelta !== null && (
              <p className={`text-xs font-medium ${ev.totalDelta >= 0 ? "text-emerald-700" : "text-red-600"}`}>
                {signed(ev.totalDelta)} dari percobaan sebelumnya
              </p>
            )}
          </div>
        </div>

        {ev.lowEffort && (
          <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <p className="font-semibold">
              Baru {ev.answered} dari {ev.total} soal yang dijawab
            </p>
            <p className="mt-1">
              Evaluasi ini belum mencerminkan kemampuanmu. Topik yang semua soalnya kosong ditandai &ldquo;Belum dikerjakan&rdquo;.{" "}
              <Link href={p.practice ? "/dashboard" : `/tryout/${p.packageSlug}`} className="font-semibold underline">
                Kerjakan ulang tryout sampai selesai
              </Link>{" "}
              untuk evaluasi yang akurat.
            </p>
          </div>
        )}

        <div className={`mt-5 grid gap-2 ${levels.length === 4 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3"}`}>
          {levels.map((l) => (
            <button
              key={l}
              type="button"
              onClick={() => setLevel(level === l ? "all" : l)}
              aria-pressed={level === l}
              className={`rounded-xl border p-3 text-left transition ${
                level === l ? "border-slate-900 ring-1 ring-slate-900" : "border-slate-200 hover:border-slate-300"
              }`}
            >
              <span className="flex items-center gap-1.5 text-xs text-slate-600">
                <span className={`size-2 rounded-full ${LEVEL_STYLE[l].dot}`} />
                {LEVEL_LABEL[l]}
              </span>
              <span className="mt-1 block text-2xl font-bold tabular-nums">{ev.counts[l]}</span>
              <span className="text-xs text-slate-500">topik</span>
            </button>
          ))}
        </div>
      </section>

      {/* Jarak ke ambang batas */}
      <section className="grid gap-3 sm:grid-cols-3">
        {ev.sections.map((s) => (
          <div key={s.subtest} className="rounded-2xl bg-white p-4 shadow-sm">
            <div className="flex items-baseline justify-between">
              <h2 className="font-bold">{s.subtest}</h2>
              {s.delta !== null && (
                <span className={`text-xs font-medium ${s.delta >= 0 ? "text-emerald-700" : "text-red-600"}`}>{signed(s.delta)}</span>
              )}
            </div>
            <p className="mt-1 text-2xl font-bold tabular-nums">
              {s.score}
              <span className="text-sm font-normal text-slate-500"> / {p.practice ? s.max : `ambang ${s.passing}`}</span>
            </p>
            <div className="relative mt-2 h-2 rounded-full bg-slate-200">
              <div
                className={`h-full rounded-full ${s.passed ? "bg-emerald-500" : "bg-red-500"}`}
                style={{ width: `${Math.min(100, (s.score / s.max) * 100)}%` }}
              />
              <div className="absolute -top-1 h-4 w-0.5 bg-slate-800" style={{ left: `${Math.min(100, (s.passing / s.max) * 100)}%` }} />
            </div>
            {!p.practice && (
              <p className={`mt-2 text-xs ${s.passed ? "text-emerald-700" : "text-red-600"}`}>
                {s.passed ? "Sudah melewati ambang batas" : `Butuh ${s.need} ${s.unit === "benar" ? "jawaban benar lagi" : "poin lagi"}`}
              </p>
            )}
          </div>
        ))}
      </section>

      {/* Prioritas */}
      {ev.priorities.length > 0 ? (
        <section className="rounded-2xl bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="font-bold">Fokus belajar dulu</h2>
              <p className="text-xs text-slate-500">Topik dengan poin hilang terbanyak — memperbaikinya paling cepat menaikkan skor.</p>
            </div>
            <p className="text-xs font-medium text-slate-600 tabular-nums">
              {planDone}/{ev.priorities.length} selesai
            </p>
          </div>
          <div className="mt-2 h-1.5 rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-brand-500 transition-all"
              style={{ width: `${(planDone / ev.priorities.length) * 100}%` }}
            />
          </div>
          <ol className="mt-4 space-y-2">
            {ev.priorities.map((t, i) => {
              const checked = done.includes(t.key);
              return (
                <li key={t.key} className="flex items-center gap-3 rounded-xl border border-slate-200 p-3">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleDone(t.key)}
                    aria-label={`Tandai ${t.topic} sudah dipelajari`}
                    className="size-5 shrink-0 accent-brand-600"
                  />
                  <button type="button" onClick={() => focusTopic(t)} className="min-w-0 flex-1 text-left">
                    <span className={`block text-sm font-semibold ${checked ? "text-slate-400 line-through" : "text-slate-900"}`}>
                      {i + 1}. {t.topic} <span className="font-normal text-slate-500">· {t.subtest}</span>
                    </span>
                    <span className="text-xs text-slate-500">
                      Penguasaan {pct(t.mastery)} · potensi +{t.maxPoints - t.points} poin
                    </span>
                  </button>
                  <span className={`hidden shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold sm:inline ${LEVEL_STYLE[t.level].chip}`}>
                    {LEVEL_LABEL[t.level]}
                  </span>
                </li>
              );
            })}
          </ol>
          {planDone === ev.priorities.length && (
            <p className="mt-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">
              Semua prioritas sudah dipelajari. Saatnya{" "}
              <Link href={p.practice ? "/dashboard" : `/tryout/${p.packageSlug}`} className="font-semibold underline">
                ulangi tryout
              </Link>{" "}
              untuk mengukur kemajuanmu.
            </p>
          )}
        </section>
      ) : ev.counts.kuat === ev.topics.length ? (
        <section className="rounded-2xl bg-emerald-50 p-5 text-sm text-emerald-800 shadow-sm">
          Semua topik di sesi ini sudah dikuasai. Pertahankan dengan mencoba paket yang lebih sulit.
        </section>
      ) : null}

      {/* Peta penguasaan */}
      <section className="rounded-2xl bg-white p-5 shadow-sm">
        <h2 className="font-bold">Peta penguasaan materi</h2>
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Filter subtes">
          {(["all", ...SUBTESTS] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSubtest(s)}
              aria-pressed={subtest === s}
              className={`rounded-full px-3 py-1 text-sm font-medium ${
                subtest === s ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              {s === "all" ? "Semua" : s}
            </button>
          ))}
          {level !== "all" && (
            <button
              type="button"
              onClick={() => setLevel("all")}
              className={`rounded-full px-3 py-1 text-sm font-medium ${LEVEL_STYLE[level].chip}`}
            >
              {LEVEL_LABEL[level]} ×
            </button>
          )}
        </div>

        {shown.length === 0 ? (
          <p className="mt-4 rounded-lg bg-slate-50 p-4 text-sm text-slate-500">Tidak ada topik untuk filter ini.</p>
        ) : (
          <ul className="mt-4 divide-y divide-slate-100">
            {shown.map((t) => (
              <TopicRow
                key={t.key}
                t={t}
                attemptId={p.attemptId}
                open={open === t.key}
                onToggle={() => setOpen(open === t.key ? null : t.key)}
              />
            ))}
          </ul>
        )}
      </section>

      {/* Kebiasaan mengerjakan */}
      {ev.insights.length > 0 && (
        <section className="rounded-2xl bg-white p-5 shadow-sm">
          <h2 className="font-bold">Kebiasaan mengerjakan</h2>
          <ul className="mt-3 space-y-2">
            {ev.insights.map((x) => (
              <li key={x.title} className={`flex gap-3 rounded-xl border p-3 ${TONE[x.tone].box}`}>
                <span
                  aria-hidden
                  className={`grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold text-white ${TONE[x.tone].iconCls}`}
                >
                  {TONE[x.tone].icon}
                </span>
                <div className="text-sm">
                  <p className="font-semibold text-slate-900">{x.title}</p>
                  <p className="mt-0.5 text-slate-700">{x.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Tips umum */}
      <section className="rounded-2xl bg-white p-5 shadow-sm">
        <h2 className="font-bold">Tips agar cepat paham & skor maksimal</h2>
        <div className="mt-3 divide-y divide-slate-100">
          {GENERAL_TIPS.map((tip, i) => (
            <details key={tip.title} className="group py-2" open={i === 0}>
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-sm font-semibold text-slate-800">
                {tip.title}
                <span aria-hidden className="text-slate-400 transition group-open:rotate-180">
                  ▾
                </span>
              </summary>
              <p className="mt-1 text-sm text-slate-600">{tip.text}</p>
            </details>
          ))}
        </div>
      </section>

      <div className="flex flex-wrap gap-3">
        <Link href={`/hasil/${p.attemptId}/pembahasan`} className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white">
          Lihat pembahasan
        </Link>
        <Link
          href={p.practice ? "/dashboard" : `/tryout/${p.packageSlug}`}
          className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          Ulangi tryout
        </Link>
        <Link href={`/hasil/${p.attemptId}`} className="self-center text-sm font-medium text-brand-600 hover:underline">
          ← Kembali ke hasil
        </Link>
      </div>
    </div>
  );
}

function TopicRow({ t, attemptId, open, onToggle }: { t: TopicStat; attemptId: string; open: boolean; onToggle: () => void }) {
  const tkp = t.subtest === "TKP";
  const panelId = `topik-panel-${t.key}`;
  return (
    <li id={`topik-${t.key}`} className="scroll-mt-20 py-2">
      <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={panelId} className="flex w-full items-center gap-3 py-1 text-left">
        <span className={`size-2.5 shrink-0 rounded-full ${LEVEL_STYLE[t.level].dot}`} aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span className="truncate text-sm font-semibold text-slate-900">
              {t.topic} <span className="font-normal text-slate-400">· {t.subtest}</span>
            </span>
            <span className="shrink-0 text-sm font-bold tabular-nums">{pct(t.mastery)}</span>
          </span>
          <span className="mt-1 block h-1.5 rounded-full bg-slate-100">
            <span className={`block h-full rounded-full ${LEVEL_STYLE[t.level].bar}`} style={{ width: pct(t.mastery) }} />
          </span>
        </span>
        <span aria-hidden className={`text-slate-400 transition ${open ? "rotate-180" : ""}`}>
          ▾
        </span>
      </button>

      {open && (
        <div id={panelId} className="mt-2 ml-5 space-y-3 rounded-xl bg-slate-50 p-3 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${LEVEL_STYLE[t.level].chip}`}>{LEVEL_LABEL[t.level]}</span>
            <span className="text-xs text-slate-600">
              {t.level === "belum"
                ? `Semua ${t.total} soal dikosongkan — belum bisa dinilai`
                : tkp
                ? `${t.correct} opsi terbaik · ${t.total - t.correct - t.blank} kurang tepat · ${t.blank} kosong · rata-rata ${(t.points / t.total).toFixed(1)}/5`
                : `${t.correct} benar · ${t.wrong} salah · ${t.blank} kosong dari ${t.total} soal`}
            </span>
          </div>
          {t.doubtful > 0 && (
            <p className="text-xs text-slate-600">
              {t.doubtful} soal ditandai ragu, {t.doubtfulRight} di antaranya {tkp ? "sudah opsi terbaik" : "benar"}
              {t.level === "kuat" && t.doubtfulRight > 0 && " — kuasai lagi agar kamu yakin saat ujian"}.
            </p>
          )}
          {t.missedNos.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-slate-700">
              {t.level === "belum" ? "Coba kerjakan soal" : tkp ? "Belum opsi terbaik" : "Pelajari ulang soal"}:
            </p>
              <div className="mt-1 flex flex-wrap gap-1">
                {t.missedNos.map((n) => (
                  <Link
                    key={n}
                    href={`/hasil/${attemptId}/pembahasan#soal-${n}`}
                    className="grid h-7 min-w-7 place-items-center rounded bg-white px-1 text-xs font-semibold text-slate-700 ring-1 ring-slate-200 hover:ring-brand-400"
                  >
                    {n}
                  </Link>
                ))}
              </div>
            </div>
          )}
          <div>
            <p className="text-xs font-semibold text-slate-700">{t.level === "kuat" ? "Cara mempertahankan" : "Tips belajar"}:</p>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-slate-700">
              {tipsFor(t.subtest, t.topic).map((tip) => (
                <li key={tip}>{tip}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </li>
  );
}
