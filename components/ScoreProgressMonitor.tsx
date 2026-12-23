"use client";

import { useState } from "react";

export interface ProgressAttemptItem {
  id: string;
  title: string;
  submittedAt: string;
  scoreTotal: number;
  scoreTwk: number | null;
  scoreTiu: number | null;
  scoreTkp: number | null;
  passed: boolean;
}

type MetricKey = "total" | "twk" | "tiu" | "tkp";

const METRIC_META: Record<MetricKey, { label: string; threshold: number; max: number }> = {
  total: { label: "Total", threshold: 311, max: 550 },
  twk: { label: "TWK", threshold: 65, max: 150 },
  tiu: { label: "TIU", threshold: 80, max: 175 },
  tkp: { label: "TKP", threshold: 166, max: 225 },
};

function getMetricValue(item: ProgressAttemptItem, metric: MetricKey): number {
  if (metric === "twk") return item.scoreTwk ?? 0;
  if (metric === "tiu") return item.scoreTiu ?? 0;
  if (metric === "tkp") return item.scoreTkp ?? 0;
  return item.scoreTotal;
}

function fmtDateShort(iso: string): string {
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  }).format(new Date(iso));
}

/** Grafik perkembangan skor tryout dari percobaan #1 hingga terbaru (tidak termasuk latihan materi). */
export function ScoreProgressMonitor({ attempts }: { attempts: ProgressAttemptItem[] }) {
  const [metric, setMetric] = useState<MetricKey>("total");
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  if (attempts.length === 0) {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900">Monitor Progress Skor</h2>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
            Belum ada data
          </span>
        </div>
        <p className="mt-2 text-sm text-slate-500">
          Kerjakan tryout pertamamu untuk mulai memantau grafik perkembangan skor (Latihan Materi tidak dihitung).
        </p>
      </section>
    );
  }

  const meta = METRIC_META[metric];
  const values = attempts.map((a) => getMetricValue(a, metric));
  const firstVal = values[0];
  const lastVal = values[values.length - 1];
  const delta = lastVal - firstVal;
  const passedCount = attempts.filter((a) => a.passed).length;

  let trendLabel = "Skor Pertama";
  let trendClass = "bg-slate-900 text-white";
  if (attempts.length >= 2) {
    if (delta > 0) {
      trendLabel = "Grafik Naik";
      trendClass = "bg-slate-900 text-white";
    } else if (delta === 0) {
      trendLabel = "Stabil";
      trendClass = "bg-slate-700 text-white";
    } else {
      trendLabel = "Perlu Evaluasi";
      trendClass = "bg-rose-600 text-white";
    }
  }

  // Dimensi SVG
  const minWidth = 540;
  const stepX = attempts.length <= 6 ? 92 : 76;
  const padX = 44;
  const width = Math.max(minWidth, padX * 2 + Math.max(0, attempts.length - 1) * stepX);
  const height = 190;
  const topPad = 24;
  const bottomPad = 36;
  const plotH = height - topPad - bottomPad;

  const minVal = Math.min(...values, meta.threshold);
  const maxVal = Math.max(...values, meta.threshold);
  const yMin = Math.max(0, Math.floor((minVal - (maxVal - minVal) * 0.25) / 10) * 10);
  const yMax = Math.min(meta.max, Math.ceil((maxVal + Math.max(20, (maxVal - minVal) * 0.2)) / 10) * 10);
  const span = Math.max(10, yMax - yMin);

  const toY = (v: number) => topPad + plotH - ((v - yMin) / span) * plotH;
  const points = values.map((v, i) => {
    const x =
      attempts.length === 1
        ? width / 2
        : padX + (i / (attempts.length - 1)) * (width - padX * 2);
    const y = toY(v);
    return { x, y, v, item: attempts[i], index: i };
  });

  const polylinePoints = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  const areaPath =
    points.length >= 2
      ? `M ${points[0].x.toFixed(1)},${(topPad + plotH).toFixed(1)} ` +
        points.map((p) => `L ${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ") +
        ` L ${points[points.length - 1].x.toFixed(1)},${(topPad + plotH).toFixed(1)} Z`
      : "";
  const thresholdY = toY(meta.threshold);
  const inspected = points[activeIndex ?? points.length - 1];

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900 sm:text-lg">Monitor Progress Skor</h2>
          <p className="text-xs text-slate-500">
            Perkembangan dari Tryout #1 hingga #{attempts.length} (Latihan Materi tidak dihitung)
          </p>
        </div>

        {/* Toggle metrik & badge tren seperti referensi */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-full border border-slate-200 bg-slate-50 p-0.5 text-xs">
            {(["total", "twk", "tiu", "tkp"] as const).map((k) => {
              const active = metric === k;
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => setMetric(k)}
                  className={`rounded-full px-3 py-1 font-semibold transition ${
                    active ? "bg-white text-slate-900 shadow-2xs" : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  {METRIC_META[k].label}
                </button>
              );
            })}
            <span className={`ml-1 rounded-full px-3 py-1 font-bold ${trendClass}`}>{trendLabel}</span>
          </div>
        </div>
      </div>

      {/* Angka perubahan besar */}
      <div className="mt-4 flex flex-wrap items-baseline gap-3">
        {attempts.length >= 2 ? (
          <>
            <span
              className={`text-4xl font-extrabold tracking-tight tabular-nums ${
                delta > 0 ? "text-emerald-600" : delta < 0 ? "text-rose-600" : "text-slate-700"
              }`}
            >
              {delta > 0 ? `+${delta}` : delta}
            </span>
            <span className="text-sm text-slate-600">
              {delta > 0
                ? `kenaikan poin ${meta.label} dari Tryout #1 ke #${attempts.length}`
                : delta < 0
                  ? `penurunan poin ${meta.label} dari Tryout #1 ke #${attempts.length}`
                  : `poin ${meta.label} sama dengan Tryout #1`}
            </span>
          </>
        ) : (
          <>
            <span className="text-4xl font-extrabold tracking-tight tabular-nums text-brand-700">{firstVal}</span>
            <span className="text-sm text-slate-600">
              skor {meta.label} pada Tryout #1 · kerjakan tryout berikutnya untuk melihat tren
            </span>
          </>
        )}
      </div>

      {/* Area Grafik Garis */}
      <div className="mt-4 overflow-x-auto rounded-2xl border border-slate-200 bg-slate-50/50 p-3 sm:p-4">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-48 w-full min-w-[500px]"
          role="img"
          aria-label={`Grafik perkembangan skor ${meta.label} dari Tryout #1 sampai #${attempts.length}`}
        >
          <defs>
            <linearGradient id="scoreAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#2f66c0" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#2f66c0" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {/* Garis Ambang Batas */}
          <line
            x1={16}
            y1={thresholdY}
            x2={width - 16}
            y2={thresholdY}
            stroke="#10b981"
            strokeWidth={1.6}
            strokeDasharray="5 5"
          />
          <text
            x={20}
            y={Math.max(14, thresholdY - 7)}
            className="fill-emerald-700 text-[10px] font-bold tracking-wider uppercase"
          >
            AMBANG BATAS {meta.threshold}
          </text>

          {/* Area di bawah garis */}
          {areaPath && <path d={areaPath} fill="url(#scoreAreaGrad)" />}

          {/* Garis tren utama */}
          {points.length >= 2 && (
            <polyline
              fill="none"
              stroke="#2563eb"
              strokeWidth={3}
              strokeLinecap="round"
              strokeLinejoin="round"
              points={polylinePoints}
            />
          )}

          {/* Titik & label nilai */}
          {points.map((p) => {
            const isLast = p.index === points.length - 1;
            const isPassedMetric = p.v >= meta.threshold;
            const isSelected = inspected.index === p.index;
            return (
              <g
                key={p.item.id}
                className="cursor-pointer"
                onMouseEnter={() => setActiveIndex(p.index)}
                onClick={() => setActiveIndex(p.index)}
              >
                {isSelected && (
                  <line
                    x1={p.x}
                    y1={topPad}
                    x2={p.x}
                    y2={topPad + plotH}
                    stroke="#94a3b8"
                    strokeWidth={1}
                    strokeDasharray="3 3"
                  />
                )}
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={isLast ? 7 : 5.5}
                  fill={isLast ? "#f59e0b" : "#ffffff"}
                  stroke={isLast ? "#0f172a" : isPassedMetric ? "#10b981" : "#2563eb"}
                  strokeWidth={2.5}
                />
                <text
                  x={p.x}
                  y={height - 12}
                  textAnchor="middle"
                  className={
                    isLast
                      ? "fill-slate-900 text-[12px] font-extrabold tabular-nums"
                      : "fill-slate-500 text-[11px] font-medium tabular-nums"
                  }
                >
                  {p.v}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Ringkasan titik terpilih & pill bawah */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 font-semibold text-emerald-700">
          <span aria-hidden>▲</span>
          {passedCount > 0
            ? `Lulus ambang batas pada ${passedCount} dari ${attempts.length} tryout`
            : `Target ambang batas: TWK 65 · TIU 80 · TKP 166 (Total 311)`}
        </span>

        {inspected && (
          <span className="text-slate-600">
            <strong>Tryout #{inspected.index + 1}:</strong> {inspected.item.title} ({fmtDateShort(inspected.item.submittedAt)})
            {" · "}
            <strong className="tabular-nums text-slate-900">{inspected.item.scoreTotal}</strong>
            {inspected.item.scoreTwk !== null && (
              <span className="text-slate-500 tabular-nums">
                {" "}
                ({inspected.item.scoreTwk}/{inspected.item.scoreTiu}/{inspected.item.scoreTkp})
              </span>
            )}
          </span>
        )}
      </div>
    </section>
  );
}
