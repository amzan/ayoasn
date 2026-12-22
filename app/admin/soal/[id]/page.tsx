import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionButton } from "@/components/admin/ActionButton";
import { QuestionForm, type QuestionFormValue } from "@/components/admin/QuestionForm";
import { Badge, Card, formatDate, Notice, PageHeader, SubtestBadge } from "@/components/admin/ui";
import { listTopics, param } from "@/lib/admin/queries";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { deleteQuestion, setQuestionActive } from "../../_actions/questions";

export const metadata: Metadata = { title: "Ubah Soal" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function EditQuestionPage({ params, searchParams }: PageProps<"/admin/soal/[id]">) {
  await requireAdmin();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!UUID.test(id)) notFound();

  const supabase = await createClient();
  const [{ data: q }, topics, { data: usage }, { count: attemptCount }] = await Promise.all([
    supabase
      .from("questions")
      .select(
        "id, subtest, topic_id, difficulty, body, image_url, explanation, is_active, created_at, updated_at, question_options(label, body, image_url, is_correct, weight)",
      )
      .eq("id", id)
      .maybeSingle(),
    listTopics(supabase),
    supabase.from("package_questions").select("package:packages(id, title, is_published)").eq("question_id", id),
    supabase.from("attempts").select("id", { count: "exact", head: true }).contains("question_order", [id]),
  ]);
  if (!q) notFound();

  const question = q as unknown as QuestionFormValue & {
    id: string;
    created_at: string;
    updated_at: string;
    question_options: QuestionFormValue["options"];
  };
  const initial: QuestionFormValue = {
    ...question,
    options: [...question.question_options].sort((a, b) => a.label.localeCompare(b.label)),
  };
  const packages = ((usage ?? []) as unknown as { package: { id: string; title: string; is_published: boolean } }[]).map(
    (u) => u.package,
  );
  const usedInAttempts = (attemptCount ?? 0) > 0;

  return (
    <>
      <PageHeader title="Ubah Soal" back={{ href: "/admin/soal", label: "Bank Soal" }} />
      {param(sp.saved) === "1" && (
        <div className="mb-4">
          <Notice tone="success">Soal tersimpan.</Notice>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <div className="min-w-0">
          {usedInAttempts && (
            <div className="mb-4">
              <Notice tone="info">
                Soal ini sudah dikerjakan di {attemptCount} percobaan. Perbaikan teks/pembahasan akan terlihat di pembahasan
                peserta; subtes tidak bisa diubah.
              </Notice>
            </div>
          )}
          <QuestionForm key={question.updated_at} questionId={question.id} initial={initial} topics={topics} />
        </div>

        <aside className="space-y-4">
          <Card className="p-4! text-sm">
            <h2 className="mb-3 font-semibold">Info</h2>
            <dl className="space-y-2 text-slate-600">
              <div className="flex justify-between gap-2">
                <dt>Subtes</dt>
                <dd>
                  <SubtestBadge subtest={question.subtest} />
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>Status</dt>
                <dd>{question.is_active ? <Badge tone="green">Aktif</Badge> : <Badge tone="amber">Nonaktif</Badge>}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>Dibuat</dt>
                <dd>{formatDate(question.created_at)}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>Dikerjakan</dt>
                <dd>{attemptCount ?? 0}×</dd>
              </div>
            </dl>
          </Card>

          <Card className="p-4! text-sm">
            <h2 className="mb-2 font-semibold">Dipakai di paket</h2>
            {packages.length === 0 ? (
              <p className="text-slate-500">Belum dipasang ke paket mana pun.</p>
            ) : (
              <ul className="space-y-1">
                {packages.map((p) => (
                  <li key={p.id}>
                    <Link href={`/admin/paket/${p.id}/soal`} className="text-brand-600 hover:underline">
                      {p.title}
                    </Link>
                    {!p.is_published && <span className="ml-1 text-xs text-slate-400">(draf)</span>}
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="space-y-2 p-4!">
            <ActionButton
              action={setQuestionActive.bind(null, question.id, !question.is_active)}
              variant="secondary"
              className="w-full"
            >
              {question.is_active ? "Nonaktifkan soal" : "Aktifkan soal"}
            </ActionButton>
            <ActionButton
              action={deleteQuestion.bind(null, question.id)}
              variant="danger"
              className="w-full"
              disabled={usedInAttempts}
              confirmMessage="Hapus soal ini secara permanen? Soal juga dilepas dari semua paket."
            >
              Hapus soal
            </ActionButton>
            {usedInAttempts && (
              <p className="text-xs text-slate-500">Soal yang pernah dikerjakan tidak bisa dihapus; nonaktifkan saja.</p>
            )}
          </Card>
        </aside>
      </div>
    </>
  );
}
