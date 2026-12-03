import type { Metadata } from "next";
import { QuestionForm } from "@/components/admin/QuestionForm";
import { Notice, PageHeader } from "@/components/admin/ui";
import { SUBTESTS } from "@/lib/admin/question-input";
import { listTopics, param } from "@/lib/admin/queries";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Tambah Soal" };

export default async function NewQuestionPage({ searchParams }: PageProps<"/admin/soal/baru">) {
  await requireAdmin();
  const sp = await searchParams;
  const topics = await listTopics(await createClient());
  const subtest = SUBTESTS.find((s) => s === param(sp.subtest)) ?? "TWK";
  const topic = topics.find((t) => t.id === param(sp.topic) && t.subtest === subtest)?.id ?? null;
  const saved = param(sp.saved);

  return (
    <>
      <PageHeader title="Tambah Soal" back={{ href: "/admin/soal", label: "Bank Soal" }} />
      {saved && (
        <div className="mb-4">
          <Notice tone="success">Soal tersimpan. Silakan tulis soal berikutnya.</Notice>
        </div>
      )}
      {/* key: form kosong lagi setiap kali "Simpan & tambah lagi" */}
      <QuestionForm
        key={`${subtest}-${topic}-${saved}`}
        questionId={null}
        topics={topics}
        defaultSubtest={subtest}
        defaultTopicId={topic}
      />
    </>
  );
}
