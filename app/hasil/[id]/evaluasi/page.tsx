import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { EvaluationDashboard } from "@/components/exam/EvaluationDashboard";
import { SiteHeader } from "@/components/SiteHeader";
import { requireUser } from "@/lib/auth";
import { rpcErrorCode } from "@/lib/errors";
import { evaluate, type PreviousAttempt } from "@/lib/exam/evaluation";
import type { AttemptResult, AttemptReview } from "@/lib/exam/types";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Evaluasi Belajarku", robots: { index: false, follow: false } };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function EvaluationPage({ params }: PageProps<"/hasil/[id]/evaluasi">) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
        <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-white" />}>
          <Evaluation params={params} />
        </Suspense>
      </main>
    </>
  );
}

async function Evaluation({ params }: { params: PageProps<"/hasil/[id]/evaluasi">["params"] }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  await requireUser(`/hasil/${id}/evaluasi`);

  const supabase = await createClient();
  const [res, rev, own] = await Promise.all([
    supabase.rpc("get_attempt_result", { p_attempt_id: id }),
    supabase.rpc("get_attempt_review", { p_attempt_id: id }),
    supabase.from("attempts").select("user_id").eq("id", id).maybeSingle(),
  ]);
  const error = res.error ?? rev.error;
  if (error) {
    const code = rpcErrorCode(error);
    if (code === "ATTEMPT_IN_PROGRESS") redirect(`/ujian/${id}`);
    if (code === "ATTEMPT_NOT_FOUND") notFound();
    throw new Error("Gagal memuat evaluasi.");
  }
  const result = res.data as AttemptResult;
  const { questions } = rev.data as AttemptReview;

  // Percobaan sebelumnya pada paket yang sama, untuk melihat kemajuan.
  const [{ data: pkg }, { data: prev }] = await Promise.all([
    supabase.from("packages").select("duration_minutes, is_practice").eq("id", result.package.id).maybeSingle(),
    own.data
      ? supabase
          .from("attempts")
          .select("score_total, section_results")
          .eq("user_id", own.data.user_id)
          .eq("package_id", result.package.id)
          .neq("status", "in_progress")
          .neq("id", id)
          .lt("submitted_at", result.submitted_at)
          .order("submitted_at", { ascending: false })
          .limit(1)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const previous: PreviousAttempt | null = prev
    ? { score_total: prev.score_total ?? 0, sections: prev.section_results as PreviousAttempt["sections"] }
    : null;

  const practice = pkg?.is_practice ?? false;
  // Latihan tanpa timer: analisis pemakaian waktu tidak berlaku.
  const evaluation = evaluate(result, questions, { durationMinutes: practice ? null : (pkg?.duration_minutes ?? null), previous });

  return (
    <EvaluationDashboard
      attemptId={id}
      packageTitle={result.package.title}
      packageSlug={result.package.slug}
      submittedAt={result.submitted_at}
      scoreTotal={result.score_total}
      maxTotal={result.sections.reduce((n, s) => n + s.max_score, 0)}
      passed={result.passed}
      practice={practice}
      evaluation={evaluation}
    />
  );
}
