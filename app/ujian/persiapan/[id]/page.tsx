import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { PreTryoutForm } from "@/components/exam/PreTryoutForm";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { requireUser } from "@/lib/auth";
import { messageForCode } from "@/lib/errors";
import { getFormasiMinistries } from "@/lib/formasi";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Persiapan Tryout", robots: { index: false, follow: false } };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function PreTryoutPage({
  params,
  searchParams,
}: PageProps<"/ujian/persiapan/[id]">) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-xl flex-1 px-4 py-8">
        <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-white" />}>
          <PrepContent params={params} searchParams={searchParams} />
        </Suspense>
      </main>
      <SiteFooter />
    </>
  );
}

async function PrepContent({
  params,
  searchParams,
}: {
  params: PageProps<"/ujian/persiapan/[id]">["params"];
  searchParams: PageProps<"/ujian/persiapan/[id]">["searchParams"];
}) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!UUID.test(id)) notFound();

  const rawBack = typeof sp.back === "string" ? sp.back : "/dashboard";
  const back = rawBack.startsWith("/") && !rawBack.startsWith("//") ? rawBack : "/dashboard";
  const user = await requireUser(`/ujian/persiapan/${id}?back=${encodeURIComponent(back)}`);

  const supabase = await createClient();
  const [{ data: pkg }, { data: open }, { data: profile }, ministries] = await Promise.all([
    supabase
      .from("packages")
      .select("id, title, duration_minutes, is_practice, package_sections(question_count)")
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("attempts")
      .select("id")
      .eq("user_id", user.id)
      .eq("package_id", id)
      .eq("status", "in_progress")
      .gt("deadline_at", new Date().toISOString())
      .maybeSingle(),
    supabase.from("profiles").select("full_name, formation, expected_score").eq("id", user.id).maybeSingle(),
    getFormasiMinistries(),
  ]);

  if (!pkg) notFound();
  if (open?.id) redirect(`/ujian/${open.id}`);

  const totalQuestions = (pkg.package_sections ?? []).reduce((sum, s) => sum + s.question_count, 0);
  const errorCode = typeof sp.error === "string" ? sp.error : null;
  const errorMessage =
    errorCode === "INVALID_INPUT"
      ? "Lengkapi Nama Lengkap, Formasi, dan Ekspektasi Skor (1–550) terlebih dahulu."
      : errorCode
        ? messageForCode(errorCode)
        : null;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      <div className="border-b border-slate-100 pb-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-brand-600">Persiapan Tryout</p>
        <h1 className="mt-1 text-xl font-bold text-slate-900">{pkg.title}</h1>
        <p className="mt-1 text-sm text-slate-500">
          {totalQuestions} soal · {pkg.duration_minutes} menit · Timer baru berjalan setelah kamu menekan{" "}
          <span className="font-semibold text-slate-700">Siap</span>.
        </p>
      </div>

      <div className="mt-5">
        <PreTryoutForm
          packageId={pkg.id}
          back={back}
          ministries={ministries}
          initialFullName={profile?.full_name ?? ""}
          initialFormation={profile?.formation ?? ""}
          initialExpectedScore={profile?.expected_score ?? null}
          errorMessage={errorMessage}
        />
      </div>
    </div>
  );
}
