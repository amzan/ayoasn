import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { PassConfetti } from "@/components/exam/PassConfetti";
import { TryoutReviewCard } from "@/components/exam/TryoutReviewCard";
import { SiteHeader } from "@/components/SiteHeader";
import { WhatsAppChannelCta } from "@/components/WhatsAppChannelCta";
import { requireUser } from "@/lib/auth";
import { rpcErrorCode } from "@/lib/errors";
import type { AttemptResult } from "@/lib/exam/types";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Hasil Ujian", robots: { index: false, follow: false } };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function ResultPage({ params }: PageProps<"/hasil/[id]">) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
        <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-white" />}>
          <Result params={params} />
        </Suspense>
      </main>
    </>
  );
}

async function Result({ params }: { params: PageProps<"/hasil/[id]">["params"] }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const user = await requireUser(`/hasil/${id}`);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_attempt_result", { p_attempt_id: id });
  if (error) {
    const code = rpcErrorCode(error);
    if (code === "ATTEMPT_IN_PROGRESS") redirect(`/ujian/${id}`);
    if (code === "ATTEMPT_NOT_FOUND") notFound();
    throw new Error("Gagal memuat hasil.");
  }
  const r = data as AttemptResult;
  const [{ data: pkg }, { data: existingReview }, { data: firstTryout }] = await Promise.all([
    supabase.from("packages").select("is_practice").eq("id", r.package.id).maybeSingle(),
    supabase.from("tryout_reviews").select("id").eq("user_id", user.id).maybeSingle(),
    supabase
      .from("attempts")
      .select("id, package:packages!inner(is_practice)")
      .eq("user_id", user.id)
      .neq("status", "in_progress")
      .eq("package.is_practice", false)
      .order("submitted_at", { ascending: true, nullsFirst: false })
      .order("started_at", { ascending: true })
      .limit(1)
      .maybeSingle(),
  ]);
  // Latihan Materi: tanpa label lulus/ambang batas & tanpa peringkat.
  const practice = pkg?.is_practice ?? false;
  const showReviewForm = !practice && !existingReview && firstTryout?.id === id;
  const max = r.sections.reduce((n, s) => n + s.max_score, 0);

  return (
    <div className="space-y-4">
      {!practice && r.passed && <PassConfetti attemptId={id} />}
      <section className="rounded-2xl bg-white p-6 text-center shadow-sm">
        <p className="text-sm text-slate-500">{r.package.title}</p>
        <p className="mt-2 text-5xl font-bold text-slate-900 tabular-nums">{r.score_total}</p>
        <p className="text-sm text-slate-500">dari {max}</p>
        {practice ? (
          <p className="mt-3 inline-block rounded-full bg-brand-50 px-4 py-1 text-sm font-bold text-brand-700">Latihan Materi</p>
        ) : (
          <p
            className={`mt-3 inline-block rounded-full px-4 py-1 text-sm font-bold ${
              r.passed ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-700"
            }`}
          >
            {r.passed ? "LULUS ambang batas" : "BELUM LULUS ambang batas"}
          </p>
        )}
        {r.status === "expired" && <p className="mt-2 text-xs text-slate-500">Waktu habis — jawaban dikirim otomatis.</p>}
      </section>

      <section className="grid gap-3 sm:grid-cols-3">
        {r.sections.map((s) => (
          <div key={s.subtest} className="rounded-2xl bg-white p-4 shadow-sm">
            <div className="flex items-baseline justify-between">
              <h2 className="font-bold">{s.subtest}</h2>
              {!practice && (
                <span className={`text-xs font-semibold ${s.passed ? "text-emerald-700" : "text-red-600"}`}>
                  {s.passed ? "Memenuhi" : "Di bawah"} ambang {s.passing_grade}
                </span>
              )}
            </div>
            <p className="mt-2 text-2xl font-bold tabular-nums">
              {s.score}
              <span className="text-sm font-normal text-slate-500"> / {s.max_score}</span>
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {s.correct !== null ? `${s.correct} benar · ${s.wrong} salah · ` : `${s.answered} dijawab · `}
              {s.blank} kosong
            </p>
            {/* Rincian hitung: benar × poin (salah/kosong 0); TKP = jumlah bobot 1–5. */}
            <p className="mt-1 text-xs text-slate-600 tabular-nums">
              {s.correct !== null
                ? `${s.correct} × ${s.max_score / s.total} = ${s.score}${practice ? "" : ` · min. ${Math.ceil(s.passing_grade / (s.max_score / s.total))} benar`}`
                : `Jumlah poin opsi (1–5) = ${s.score} · rata-rata ${s.answered ? (s.score / s.answered).toFixed(1) : 0}/soal`}
            </p>
            {/* Grafik: skor terhadap skor maksimal, garis = ambang batas. */}
            <div
              role="img"
              aria-label={`${s.subtest}: ${s.score} dari ${s.max_score}, ambang ${s.passing_grade}`}
              className="relative mt-3 h-2 rounded-full bg-slate-200"
            >
              <div
                className={`h-full rounded-full ${practice ? "bg-brand-500" : s.passed ? "bg-emerald-500" : "bg-red-500"}`}
                style={{ width: `${Math.min(100, (s.score / s.max_score) * 100)}%` }}
              />
              {!practice && (
                <div
                  className="absolute -top-1 h-4 w-0.5 bg-slate-800"
                  style={{ left: `${Math.min(100, (s.passing_grade / s.max_score) * 100)}%` }}
                />
              )}
            </div>
          </div>
        ))}
      </section>

      <Link
        href={`/hasil/${id}/evaluasi`}
        className="flex items-center gap-4 rounded-2xl bg-brand-600 p-4 text-white shadow-sm transition hover:bg-brand-700"
      >
        <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-full bg-white/15 text-xl">
          📊
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-bold">Evaluasi Belajarku</span>
          <span className="block text-sm text-brand-100">
            Lihat topik yang perlu dipelajari ulang, yang sudah dikuasai, dan tips menaikkan skormu.
          </span>
        </span>
        <span aria-hidden className="text-xl">
          →
        </span>
      </Link>

      {practice && <WhatsAppChannelCta />}
      {showReviewForm && <TryoutReviewCard attemptId={id} />}

      <div className="flex flex-wrap gap-3">
        <Link
          href={`/hasil/${id}/pembahasan`}
          className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          Lihat pembahasan
        </Link>
        {!practice && (
          <Link
            href={`/peringkat/${r.package.id}`}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Peringkat
          </Link>
        )}
        <Link href="/dashboard" className="self-center text-sm font-medium text-brand-600 hover:underline">
          ← Kembali ke dashboard
        </Link>
      </div>
    </div>
  );
}
