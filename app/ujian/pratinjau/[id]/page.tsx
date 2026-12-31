import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ExamClient } from "@/components/exam/ExamClient";
import { RichText } from "@/components/exam/RichText";
import { requireAdmin } from "@/lib/auth";
import { buildPreview, type PreviewPackage, type PreviewRow } from "@/lib/exam/preview";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Pratinjau Paket", robots: { index: false, follow: false } };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Pratinjau paket untuk admin (termasuk draf). Hanya membaca: tidak ada percobaan ujian yang dibuat. */
export default function PreviewPage({ params }: PageProps<"/ujian/pratinjau/[id]">) {
  return (
    <Suspense fallback={<p className="m-auto p-8 text-sm text-slate-500">Memuat soal…</p>}>
      <Preview params={params} />
    </Suspense>
  );
}

async function Preview({ params }: { params: PageProps<"/ujian/pratinjau/[id]">["params"] }) {
  await requireAdmin();
  const { id } = await params;
  if (!UUID.test(id)) notFound();

  const supabase = await createClient();
  const [{ data: pkg, error }, { data: rows, error: rowsError }] = await Promise.all([
    supabase
      .from("packages")
      .select("id, slug, title, duration_minutes, is_practice, shuffle_questions, shuffle_options, sections:package_sections(subtest, sort_order, question_count)")
      .eq("id", id)
      .maybeSingle(),
    // Memuat kunci: RLS hanya mengizinkan admin membaca tabel ini.
    supabase
      .from("package_questions")
      .select("position, question:questions(id, subtest, body, image_url, explanation, is_active, created_at, options:question_options(id, label, body, image_url, is_correct, weight))")
      .eq("package_id", id),
  ]);
  if (error || rowsError) throw new Error("Gagal memuat pratinjau paket.");
  if (!pkg) notFound();

  const { payload, keys, notes } = buildPreview(pkg as PreviewPackage, rows as unknown as PreviewRow[]);
  if (payload.questions.length === 0) {
    return (
      <div className="m-auto max-w-md p-8 text-center">
        <h1 className="text-lg font-bold">{pkg.title}</h1>
        <p className="mt-2 text-sm text-slate-600">Paket ini belum punya soal aktif untuk ditampilkan.</p>
        <p className="mt-4 flex justify-center gap-4 text-sm font-semibold text-brand-700 underline">
          <Link href={`/admin/paket/${id}/soal`}>Atur soal</Link>
          <Link href="/admin/paket">Kembali ke paket</Link>
        </p>
      </div>
    );
  }
  const shuffled = [pkg.shuffle_questions && "soal", pkg.shuffle_options && "opsi"].filter(Boolean).join(" dan ");
  if (shuffled) notes.push(`Urutan ${shuffled} diacak untuk peserta.`);

  const rendered = payload.questions.map((q) => ({
    body: <RichText text={q.body} />,
    options: q.options.map((o) => <RichText key={o.id} text={o.body} />),
  }));
  const renderedKeys = keys.map((k) => ({ ...k, explanation: k.explanation ? <RichText text={k.explanation} /> : null }));
  return (
    <ExamClient
      payload={payload}
      rendered={rendered}
      practice={pkg.is_practice}
      preview={{ notes, keys: renderedKeys, exitHref: "/admin/paket" }}
    />
  );
}
