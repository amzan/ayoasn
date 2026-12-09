import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { ExamClient } from "@/components/exam/ExamClient";
import { RichText } from "@/components/exam/RichText";
import { requireUser } from "@/lib/auth";
import { rpcErrorCode } from "@/lib/errors";
import type { ExamPayload } from "@/lib/exam/types";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Ujian", robots: { index: false, follow: false } };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function ExamPage({ params }: PageProps<"/ujian/[id]">) {
  return (
    <Suspense fallback={<p className="m-auto p-8 text-sm text-slate-500">Memuat soal…</p>}>
      <Exam params={params} />
    </Suspense>
  );
}

async function Exam({ params }: { params: PageProps<"/ujian/[id]">["params"] }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  await requireUser(`/ujian/${id}`);

  const supabase = await createClient();
  // Soal tanpa kunci/bobot; server juga menutup ujian bila waktunya sudah habis.
  const { data, error } = await supabase.rpc("get_attempt_questions", { p_attempt_id: id });
  if (error) {
    if (rpcErrorCode(error) === "ATTEMPT_NOT_FOUND") notFound();
    throw new Error("Gagal memuat soal ujian.");
  }
  const payload = data as ExamPayload;
  if (payload.attempt.status !== "in_progress") redirect(`/hasil/${id}`);

  const { data: pkg } = await supabase.from("packages").select("is_practice").eq("id", payload.attempt.package.id).maybeSingle();

  const rendered = payload.questions.map((q) => ({
    body: <RichText text={q.body} />,
    options: q.options.map((o) => <RichText key={o.id} text={o.body} />),
  }));
  return <ExamClient payload={payload} rendered={rendered} practice={pkg?.is_practice ?? false} />;
}
