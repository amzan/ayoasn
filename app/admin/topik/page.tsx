import type { Metadata } from "next";
import { ActionButton } from "@/components/admin/ActionButton";
import { ActionForm, SubmitButton } from "@/components/admin/ActionForm";
import { Card, Field, inputClass, PageHeader, SubtestBadge } from "@/components/admin/ui";
import { SUBTESTS } from "@/lib/admin/question-input";
import { requireAdmin } from "@/lib/auth";
import type { Subtest } from "@/lib/exam/types";
import { createClient } from "@/lib/supabase/server";
import { createTopic, deleteTopic, renameTopic } from "../_actions/catalog";

export const metadata: Metadata = { title: "Sub-materi" };

interface TopicRow {
  id: string;
  subtest: Subtest;
  name: string;
  questions: { count: number }[];
}

export default async function TopicsPage() {
  await requireAdmin();
  const supabase = await createClient();
  const { data } = await supabase.from("topics").select("id, subtest, name, questions(count)").order("name");
  const topics = (data ?? []) as TopicRow[];

  return (
    <>
      <PageHeader
        title="Sub-materi"
        description="Dipakai untuk mengelompokkan soal dan menampilkan analisis per materi di pembahasan."
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="grid gap-4 md:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
          {SUBTESTS.map((s) => (
            <Card key={s} className="p-4!">
              <h2 className="mb-3 flex items-center gap-2 font-semibold">
                <SubtestBadge subtest={s} />
                <span className="text-sm text-slate-500">{topics.filter((t) => t.subtest === s).length} sub-materi</span>
              </h2>
              <ul className="divide-y divide-slate-100">
                {topics
                  .filter((t) => t.subtest === s)
                  .map((t) => {
                    const used = t.questions[0]?.count ?? 0;
                    return (
                      <li key={t.id} className="py-2">
                        <details className="group">
                          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-sm">
                            <span className="min-w-0 truncate text-slate-800">{t.name}</span>
                            <span className="shrink-0 text-xs text-slate-400">{used} soal</span>
                          </summary>
                          <ActionForm action={renameTopic} className="mt-2 flex gap-2" showSuccess={false}>
                            <input type="hidden" name="id" value={t.id} />
                            <input name="name" defaultValue={t.name} aria-label="Nama sub-materi" className={inputClass} required />
                            <SubmitButton variant="secondary" pendingText="…">
                              Simpan
                            </SubmitButton>
                          </ActionForm>
                          <ActionButton
                            action={deleteTopic.bind(null, t.id)}
                            className="mt-1 text-red-600!"
                            confirmMessage={
                              used > 0
                                ? `Hapus "${t.name}"? ${used} soal akan menjadi tanpa sub-materi.`
                                : `Hapus "${t.name}"?`
                            }
                          >
                            Hapus
                          </ActionButton>
                        </details>
                      </li>
                    );
                  })}
              </ul>
            </Card>
          ))}
        </div>

        <Card className="h-fit">
          <h2 className="mb-4 font-semibold">Tambah sub-materi</h2>
          <ActionForm action={createTopic} resetOnSuccess className="space-y-3">
            <Field label="Subtes" htmlFor="topic-subtest">
              <select id="topic-subtest" name="subtest" className={inputClass} defaultValue="TWK">
                {SUBTESTS.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </Field>
            <Field label="Nama" htmlFor="topic-name">
              <input id="topic-name" name="name" required className={inputClass} placeholder="mis. Numerik - Deret Angka" />
            </Field>
            <SubmitButton>Tambah</SubmitButton>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
