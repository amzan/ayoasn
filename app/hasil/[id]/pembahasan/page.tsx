import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { EvaluationSummaryCard } from "@/components/exam/EvaluationSummary";
import { RichText } from "@/components/exam/RichText";
import { SiteHeader } from "@/components/SiteHeader";
import { requireUser } from "@/lib/auth";
import { rpcErrorCode } from "@/lib/errors";
import { evaluate } from "@/lib/exam/evaluation";
import type { AttemptResult, AttemptReview, ReviewQuestion } from "@/lib/exam/types";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Pembahasan", robots: { index: false, follow: false } };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function ReviewPage({ params }: PageProps<"/hasil/[id]/pembahasan">) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
        <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-white" />}>
          <Review params={params} />
        </Suspense>
      </main>
    </>
  );
}

function status(q: ReviewQuestion) {
  if (!q.answer) return { label: "Kosong", cls: "bg-slate-200 text-slate-700" };
  if (q.subtest === "TKP") return { label: `+${q.points}`, cls: "bg-brand-100 text-brand-800" };
  return q.is_correct
    ? { label: "Benar", cls: "bg-emerald-100 text-emerald-800" }
    : { label: "Salah", cls: "bg-red-100 text-red-700" };
}

async function Review({ params }: { params: PageProps<"/hasil/[id]/pembahasan">["params"] }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  await requireUser(`/hasil/${id}/pembahasan`);

  const supabase = await createClient();
  const [{ data, error }, res] = await Promise.all([
    supabase.rpc("get_attempt_review", { p_attempt_id: id }),
    supabase.rpc("get_attempt_result", { p_attempt_id: id }),
  ]);
  if (error) {
    const code = rpcErrorCode(error);
    if (code === "ATTEMPT_IN_PROGRESS") redirect(`/ujian/${id}`);
    if (code === "ATTEMPT_NOT_FOUND") notFound();
    throw new Error("Gagal memuat pembahasan.");
  }
  const { questions } = data as AttemptReview;
  const result = res.data as AttemptResult | null;
  const evaluation = result?.sections ? evaluate(result, questions) : null;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-xl font-bold">Pembahasan</h1>
        <Link href={`/hasil/${id}`} className="text-sm font-medium text-brand-600 hover:underline">
          ← Kembali ke hasil
        </Link>
      </div>

      {evaluation && (
        <EvaluationSummaryCard evaluation={evaluation} attemptId={id} subtitle={`Ringkasan dari sesi ini: ${result!.package.title}`} />
      )}

      <nav aria-label="Nomor soal" className="flex flex-wrap gap-1 rounded-2xl bg-white p-3 shadow-sm">
        {questions.map((q) => (
          <a
            key={q.id}
            href={`#soal-${q.no}`}
            title={status(q).label}
            className={`grid h-8 w-8 place-items-center rounded text-xs font-semibold tabular-nums ${status(q).cls}`}
          >
            {q.no}
          </a>
        ))}
      </nav>

      {questions.map((q) => {
        const st = status(q);
        return (
          <article key={q.id} id={`soal-${q.no}`} className="scroll-mt-4 rounded-2xl bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-bold">
                No. {q.no} · {q.subtest}
              </span>
              {q.topic && <span className="text-slate-500">{q.topic}</span>}
              <span className={`ml-auto rounded-full px-2 py-0.5 font-semibold ${st.cls}`}>{st.label}</span>
            </div>
            <RichText text={q.body} className="mt-3" />
            {q.image_url && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={q.image_url} alt={`Gambar soal nomor ${q.no}`} className="mt-3 max-h-96 max-w-full rounded-lg border" />
            )}

            <ul className="mt-4 space-y-2">
              {q.options.map((o) => {
                const chosen = o.id === q.answer;
                const good = q.subtest === "TKP" ? o.weight === 5 : o.is_correct;
                return (
                  <li
                    key={o.id}
                    className={`flex gap-3 rounded-lg border p-3 text-sm ${
                      good ? "border-emerald-400 bg-emerald-50" : chosen ? "border-red-300 bg-red-50" : "border-slate-200"
                    }`}
                  >
                    <span className="font-bold">{o.label}.</span>
                    <div className="flex-1">
                      <RichText text={o.body} />
                      {o.image_url && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={o.image_url} alt={`Gambar opsi ${o.label}`} className="mt-2 max-h-40 rounded border" />
                      )}
                    </div>
                    <span className="shrink-0 text-xs text-slate-600">
                      {chosen && "Jawabanmu"}
                      {q.subtest === "TKP" ? ` (${o.weight ?? 0})` : o.is_correct ? " ✓ Kunci" : ""}
                    </span>
                  </li>
                );
              })}
            </ul>

            {q.explanation && (
              <div className="mt-4 rounded-lg bg-slate-50 p-3 text-sm">
                <p className="mb-1 font-semibold">Pembahasan</p>
                <RichText text={q.explanation} />
              </div>
            )}
          </article>
        );
      })}
    </div>
  );
}
