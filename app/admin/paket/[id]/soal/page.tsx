import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionButton } from "@/components/admin/ActionButton";
import { ActionForm, SubmitButton } from "@/components/admin/ActionForm";
import { isComplete, SectionProgress } from "@/components/admin/SectionProgress";
import {
  Badge,
  buttonClass,
  Card,
  EmptyState,
  excerpt,
  inputClass,
  Notice,
  PageHeader,
  Pagination,
  SubtestBadge,
} from "@/components/admin/ui";
import { DIFFICULTY_LABEL } from "@/lib/admin/package-input";
import { QUESTION_DIFFICULTIES, QUESTION_DIFFICULTY_LABEL, type QuestionDifficulty, SUBTESTS } from "@/lib/admin/question-input";
import { escapeLike, listTopics, pageParam, param } from "@/lib/admin/queries";
import type { SectionStatus } from "@/lib/admin/types";
import { requireAdmin } from "@/lib/auth";
import type { Subtest } from "@/lib/exam/types";
import { createClient } from "@/lib/supabase/server";
import {
  addPackageQuestions,
  autofillPackage,
  movePackageQuestion,
  removePackageQuestion,
  setPackagePublished,
} from "../../../_actions/packages";

export const metadata: Metadata = { title: "Atur Soal Paket" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAGE_SIZE = 20;

interface AssignedRow {
  position: number;
  question: {
    id: string;
    subtest: Subtest;
    difficulty: QuestionDifficulty;
    body: string;
    is_active: boolean;
    topic: { name: string } | null;
  };
}

interface CandidateRow {
  id: string;
  subtest: Subtest;
  body: string;
  topic: { name: string } | null;
}

export default async function PackageQuestionsPage({ params, searchParams }: PageProps<"/admin/paket/[id]/soal">) {
  await requireAdmin();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!UUID.test(id)) notFound();

  const supabase = await createClient();
  const [{ data: pkg }, { data: statusData }, { data: assignedData }, { data: stockData }, topics] = await Promise.all([
    supabase.from("packages").select("id, title, difficulty, is_published, is_practice").eq("id", id).maybeSingle(),
    supabase.rpc("admin_package_status", { p_package_id: id }),
    supabase
      .from("package_questions")
      .select("position, question:questions(id, subtest, difficulty, body, is_active, topic:topics(name))")
      .eq("package_id", id)
      .order("position"),
    supabase.rpc("admin_unused_question_stock"),
    listTopics(supabase),
  ]);
  if (!pkg) notFound();

  const sections = (statusData ?? []) as SectionStatus[];
  const assigned = (assignedData ?? []) as unknown as AssignedRow[];
  const complete = isComplete(sections);
  const stockRows = (stockData ?? []) as { subtest: Subtest; difficulty: QuestionDifficulty; count: number }[];
  const stockMap = new Map<string, number>();
  for (const r of stockRows) stockMap.set(`${r.subtest}:${r.difficulty}`, r.count);
  const missingSections = sections.filter((s) => s.assigned < s.question_count);
  const diffCounts = { sedang: 0, sulit: 0, sangat_sulit: 0 };
  for (const row of assigned) {
    const d = row.question.difficulty ?? "sedang";
    diffCounts[d] += 1;
  }
  const pkgDiff = (pkg.difficulty ?? "sedang") as QuestionDifficulty;

  // ---- Kandidat dari bank soal (aktif & belum ada di paket) ----
  const firstIncomplete = sections.find((s) => s.assigned < s.question_count)?.subtest;
  const subtest: Subtest =
    SUBTESTS.find((s) => s === param(sp.subtest)) ?? firstIncomplete ?? sections[0]?.subtest ?? "TWK";
  const topic = param(sp.topic);
  const q = param(sp.q);
  const page = pageParam(sp.page);

  const excludeIds = assigned.filter((a) => a.question.subtest === subtest).map((a) => a.question.id);
  let cq = supabase
    .from("questions")
    .select("id, subtest, body, topic:topics(name)", { count: "exact" })
    .eq("is_active", true)
    .eq("subtest", subtest);
  if (excludeIds.length) cq = cq.not("id", "in", `(${excludeIds.join(",")})`);
  if (topic === "none") cq = cq.is("topic_id", null);
  else if (topic) cq = cq.eq("topic_id", topic);
  if (q) cq = cq.ilike("body", `%${escapeLike(q)}%`);
  const from = (page - 1) * PAGE_SIZE;
  const { data: candData, count: candCount } = await cq
    .order("created_at", { ascending: false })
    .order("id")
    .range(from, from + PAGE_SIZE - 1);
  const candidates = (candData ?? []) as unknown as CandidateRow[];

  const qs = (overrides: Record<string, string | number>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ subtest, topic, q, page, ...overrides })) {
      if (v && !(k === "page" && v === 1)) p.set(k, String(v));
    }
    return `/admin/paket/${id}/soal?${p}#tambah`;
  };

  return (
    <>
      <PageHeader
        title={pkg.title}
        description="Pasang soal dari bank soal. Soal nonaktif tidak dihitung dan tidak disajikan."
        back={{ href: "/admin/paket", label: "Paket" }}
        actions={
          <>
            <Link href={`/admin/paket/${id}`} className={buttonClass.secondary}>
              Pengaturan paket
            </Link>
            <ActionButton
              action={setPackagePublished.bind(null, id, !pkg.is_published)}
              variant={pkg.is_published ? "secondary" : "primary"}
              disabled={!pkg.is_published && !complete}
              title={!pkg.is_published && !complete ? "Lengkapi soal dulu" : undefined}
              confirmMessage={pkg.is_published ? "Batalkan penerbitan paket ini?" : undefined}
            >
              {pkg.is_published ? "Jadikan draf" : "Terbitkan"}
            </ActionButton>
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs text-slate-600 shadow-xs">
        <span className="font-semibold text-slate-800">Tingkat paket (otomatis):</span>
        <Badge tone={pkgDiff === "sangat_sulit" ? "red" : pkgDiff === "sulit" ? "amber" : "slate"}>
          {DIFFICULTY_LABEL[pkgDiff]}
        </Badge>
        <span aria-hidden>·</span>
        <span>
          Proporsi: {diffCounts.sedang} Sedang · {diffCounts.sulit} Sulit · {diffCounts.sangat_sulit} Sangat Sulit
        </span>
      </div>

      {param(sp.created) && (
        <div className="mb-4">
          <Notice tone="success">{complete
                ? "Paket dibuat sebagai draf dan soalnya sudah terisi otomatis. Periksa lalu terbitkan."
                : "Paket dibuat sebagai draf dan diisi otomatis, tetapi bank soal belum cukup. Lengkapi sisanya."}</Notice>
        </div>
      )}

      <Card className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="mb-2 flex items-center gap-2 text-sm">
            <span className="font-semibold">Kelengkapan</span>
            {complete ? <Badge tone="green">Lengkap</Badge> : <Badge tone="amber">Belum lengkap</Badge>}
            {pkg.is_published ? <Badge tone="green">Terbit</Badge> : <Badge>Draf</Badge>}
          </div>
          <SectionProgress sections={sections} />
        </div>
        {!complete && sections.length > 0 && (
          <ActionForm action={autofillPackage.bind(null, id)} className="w-full space-y-2 lg:max-w-md">
            <div className="flex flex-col gap-2 sm:flex-row">
              <select
                name="difficulty"
                required
                defaultValue=""
                aria-label="Pilih level kesulitan soal"
                className={inputClass}
              >
                <option value="" disabled>
                  Pilih level soal…
                </option>
                {QUESTION_DIFFICULTIES.map((d) => (
                  <option key={d} value={d}>
                    Level: {QUESTION_DIFFICULTY_LABEL[d]}
                  </option>
                ))}
              </select>
              <SubmitButton variant="secondary" pendingText="Mengisi…">
                Isi otomatis
              </SubmitButton>
            </div>
            <p className="text-xs text-slate-500">
              Hanya mengambil soal yang <strong>belum dipakai paket lain</strong> sesuai level yang dipilih
              {pkg.is_practice ? "." : ", dengan sub-topik terwakili proporsional."}
            </p>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
              <p className="font-semibold text-slate-700">Stok soal belum terpakai untuk kekurangan paket ini:</p>
              <ul className="mt-1 space-y-0.5">
                {QUESTION_DIFFICULTIES.map((d) => {
                  const summary = missingSections.map((s) => {
                    const need = s.question_count - s.assigned;
                    const avail = stockMap.get(`${s.subtest}:${d}`) ?? 0;
                    const short = avail < need;
                    return (
                      <span key={s.subtest} className={short ? "font-semibold text-amber-700" : ""}>
                        {s.subtest} {avail}/{need}
                      </span>
                    );
                  });
                  return (
                    <li key={d} className="flex flex-wrap items-center gap-x-2">
                      <span className="font-medium text-slate-800">{QUESTION_DIFFICULTY_LABEL[d]}:</span>
                      {summary.map((node, idx) => (
                        <span key={idx}>
                          {idx > 0 && " · "}
                          {node}
                        </span>
                      ))}
                    </li>
                  );
                })}
              </ul>
            </div>
          </ActionForm>
        )}
      </Card>

      <div className="grid gap-6 xl:grid-cols-2">
        {/* ---- Soal terpasang ---- */}
        <section aria-labelledby="terpasang">
          <h2 id="terpasang" className="mb-3 text-lg font-semibold">
            Soal terpasang
          </h2>
          {sections.length === 0 && <EmptyState>Paket belum memiliki subtes. Atur di pengaturan paket.</EmptyState>}
          <div className="space-y-4">
            {sections.map((s) => {
              const rows = assigned.filter((a) => a.question.subtest === s.subtest);
              return (
                <Card key={s.subtest} className="p-0!">
                  <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                    <div className="flex items-center gap-2">
                      <SubtestBadge subtest={s.subtest} />
                      <span className="text-sm text-slate-600">
                        {s.assigned}/{s.question_count} soal aktif
                        {s.assigned_inactive > 0 && ` · ${s.assigned_inactive} nonaktif`}
                      </span>
                    </div>
                    <Link href={qs({ subtest: s.subtest, page: 1, topic: "", q: "" })} className="text-sm text-brand-600">
                      + Tambah
                    </Link>
                  </div>
                  {rows.length === 0 ? (
                    <p className="px-4 py-6 text-center text-sm text-slate-500">Belum ada soal.</p>
                  ) : (
                    <ol className="max-h-128 divide-y divide-slate-100 overflow-y-auto">
                      {rows.map((a, i) => (
                        <li key={a.question.id} className="flex items-start gap-2 px-4 py-2.5">
                          <span className="w-7 shrink-0 pt-0.5 text-right text-xs font-semibold text-slate-400 tabular-nums">
                            {i + 1}.
                          </span>
                          <div className="min-w-0 flex-1">
                            <Link
                              href={`/admin/soal/${a.question.id}`}
                              className="line-clamp-2 text-sm text-slate-800 hover:text-brand-600"
                            >
                              {excerpt(a.question.body, 160)}
                            </Link>
                            <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-500">
                              {a.question.topic?.name ?? "Tanpa sub-materi"}
                              {!a.question.is_active && <Badge tone="amber">Nonaktif</Badge>}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center">
                            <ActionButton
                              action={movePackageQuestion.bind(null, id, a.question.id, -1)}
                              title="Naikkan"
                              disabled={i === 0}
                            >
                              ↑
                            </ActionButton>
                            <ActionButton
                              action={movePackageQuestion.bind(null, id, a.question.id, 1)}
                              title="Turunkan"
                              disabled={i === rows.length - 1}
                            >
                              ↓
                            </ActionButton>
                            <ActionButton
                              action={removePackageQuestion.bind(null, id, a.question.id)}
                              title="Lepas dari paket"
                              className="text-red-600!"
                            >
                              ✕
                            </ActionButton>
                          </div>
                        </li>
                      ))}
                    </ol>
                  )}
                </Card>
              );
            })}
          </div>
        </section>

        {/* ---- Tambah dari bank soal ---- */}
        <section aria-labelledby="tambah-judul" id="tambah" className="scroll-mt-20">
          <h2 id="tambah-judul" className="mb-3 text-lg font-semibold">
            Tambah dari bank soal
          </h2>
          <Card className="p-4!">
            <form className="mb-4 grid gap-2 sm:grid-cols-[auto_1fr_1fr_auto]">
              <select name="subtest" defaultValue={subtest} aria-label="Subtes" className={inputClass}>
                {SUBTESTS.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
              <select name="topic" defaultValue={topic} aria-label="Sub-materi" className={inputClass}>
                <option value="">Semua sub-materi</option>
                <option value="none">— Tanpa sub-materi —</option>
                {topics
                  .filter((t) => t.subtest === subtest)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
              </select>
              <input name="q" defaultValue={q} placeholder="Cari teks soal…" aria-label="Cari" className={inputClass} />
              <button type="submit" className={buttonClass.secondary}>
                Cari
              </button>
            </form>

            <p className="mb-2 text-xs text-slate-500">
              {(candCount ?? 0).toLocaleString("id-ID")} soal {subtest} aktif belum terpasang.
              {!sections.some((s) => s.subtest === subtest) && " Subtes ini tidak ada di paket, soal tidak akan disajikan."}
            </p>

            {candidates.length === 0 ? (
              <EmptyState>
                Tidak ada soal tersedia.{" "}
                <Link href={`/admin/soal/baru?subtest=${subtest}`} className="font-medium text-brand-600">
                  Tambah soal
                </Link>{" "}
                atau{" "}
                <Link href="/admin/import" className="font-medium text-brand-600">
                  import
                </Link>
                .
              </EmptyState>
            ) : (
              <ActionForm action={addPackageQuestions.bind(null, id)}>
                <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {candidates.map((c) => (
                    <li key={c.id}>
                      <label className="flex cursor-pointer items-start gap-3 px-3 py-2.5 hover:bg-slate-50">
                        <input type="checkbox" name="question_id" value={c.id} className="mt-1 size-4 accent-brand-600" />
                        <span className="min-w-0">
                          <span className="line-clamp-2 text-sm text-slate-800">{excerpt(c.body, 180)}</span>
                          <span className="text-xs text-slate-500">{c.topic?.name ?? "Tanpa sub-materi"}</span>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
                <div className="mt-3">
                  <SubmitButton pendingText="Menambahkan…">Tambahkan yang dicentang</SubmitButton>
                </div>
              </ActionForm>
            )}
            <Pagination page={page} pageCount={Math.ceil((candCount ?? 0) / PAGE_SIZE)} hrefFor={(p) => qs({ page: p })} />
          </Card>
        </section>
      </div>
    </>
  );
}
