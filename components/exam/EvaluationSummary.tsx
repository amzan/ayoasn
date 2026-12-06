import Link from "next/link";
import { type Evaluation, evaluate, LEVEL_LABEL, type Level } from "@/lib/exam/evaluation";
import type { AttemptResult, AttemptReview, SectionResult } from "@/lib/exam/types";
import { createClient } from "@/lib/supabase/server";

export interface LatestAttempt {
  id: string;
  status: AttemptResult["status"];
  started_at: string;
  submitted_at: string;
  score_total: number;
  blank_count: number;
  section_results: SectionResult[] | null;
  package: { title: string };
}

const DOT: Record<Level, string> = {
  lemah: "bg-red-500",
  sedang: "bg-amber-500",
  kuat: "bg-emerald-500",
  belum: "bg-slate-400",
};

/** Ringkasan Evaluasi Belajarku dari tryout terakhir, untuk dashboard. */
export async function EvaluationSummary({ attempt }: { attempt: LatestAttempt }) {
  if (!attempt.section_results) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_attempt_review", { p_attempt_id: attempt.id });
  if (error || !data) return null;

  const ev = evaluate(
    {
      sections: attempt.section_results,
      score_total: attempt.score_total,
      duration_seconds: Math.floor((Date.parse(attempt.submitted_at) - Date.parse(attempt.started_at)) / 1000),
      status: attempt.status,
      blank_count: attempt.blank_count,
    },
    (data as AttemptReview).questions,
  );
  return (
    <EvaluationSummaryCard
      evaluation={ev}
      attemptId={attempt.id}
      subtitle={`Dari tryout terakhir: ${attempt.package.title}`}
    />
  );
}

/** Kartu ringkasan Evaluasi Belajarku (tanpa pengambilan data). */
export function EvaluationSummaryCard({ evaluation: ev, attemptId, subtitle }: { evaluation: Evaluation; attemptId: string; subtitle: string }) {
  const levels: Level[] = ev.counts.belum > 0 ? ["lemah", "sedang", "kuat", "belum"] : ["lemah", "sedang", "kuat"];
  const href = `/hasil/${attemptId}/evaluasi`;

  return (
    <section className="rounded-2xl border border-brand-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-semibold">Evaluasi Belajarku</h2>
          <p className="truncate text-xs text-slate-500">{subtitle}</p>
        </div>
        <Link href={href} className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700">
          Buka evaluasi lengkap →
        </Link>
      </div>

      {ev.lowEffort && (
        <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Baru {ev.answered} dari {ev.total} soal yang dijawab, jadi evaluasi belum mencerminkan kemampuanmu. Kerjakan tryout sampai
          selesai untuk hasil yang akurat.
        </p>
      )}

      <dl className={`mt-4 grid gap-2 ${levels.length === 4 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3"}`}>
        {levels.map((l) => (
          <div key={l} className="rounded-xl bg-slate-50 p-3">
            <dt className="flex items-center gap-1.5 text-xs text-slate-600">
              <span aria-hidden className={`size-2 rounded-full ${DOT[l]}`} />
              {LEVEL_LABEL[l]}
            </dt>
            <dd className="mt-1 text-xl font-bold tabular-nums">
              {ev.counts[l]} <span className="text-xs font-normal text-slate-500">topik</span>
            </dd>
          </div>
        ))}
      </dl>

      {ev.priorities.length > 0 && (
        <div className="mt-4">
          <p className="text-xs font-semibold text-slate-700">Fokus belajar dulu:</p>
          <ol className="mt-2 space-y-1.5">
            {ev.priorities.map((t, i) => (
              <li key={t.key} className="flex items-center gap-3 text-sm">
                <span className="w-4 shrink-0 text-slate-400 tabular-nums">{i + 1}.</span>
                <span className="min-w-0 flex-1 truncate">
                  {t.topic} <span className="text-slate-400">· {t.subtest}</span>
                </span>
                <span className="h-1.5 w-20 shrink-0 rounded-full bg-slate-100">
                  <span
                    className={`block h-full rounded-full ${DOT[t.level]}`}
                    style={{ width: `${Math.round(t.mastery * 100)}%` }}
                  />
                </span>
                <span className="w-10 shrink-0 text-right text-xs font-semibold tabular-nums">{Math.round(t.mastery * 100)}%</span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}
