import type { Metadata } from "next";
import Link from "next/link";
import { QuestionBulkList } from "@/components/admin/QuestionBulkList";
import { TryoutHoldBanner } from "@/components/admin/TryoutHoldBanner";
import {
  buttonClass,
  Card,
  EmptyState,
  excerpt,
  formatDate,
  inputClass,
  Notice,
  PageHeader,
  Pagination,
} from "@/components/admin/ui";
import {
  QUESTION_DIFFICULTIES,
  QUESTION_DIFFICULTY_LABEL,
  type QuestionDifficulty,
  SUBTESTS,
} from "@/lib/admin/question-input";
import { escapeLike, listPackagesBrief, listTopics, pageParam, param } from "@/lib/admin/queries";
import { requireAdmin } from "@/lib/auth";
import type { Subtest } from "@/lib/exam/types";
import { createClient } from "@/lib/supabase/server";
import { isTryoutOnHold } from "@/lib/tryout-hold";

export const metadata: Metadata = { title: "Bank Soal" };

const PAGE_SIZE = 20;
const PAKET_COUNT_OPTIONS = [
  { value: "", label: "Semua jumlah paket" },
  { value: "0", label: "0 paket (belum dipakai)" },
  { value: "1", label: "1 paket" },
  { value: "1+", label: "≥ 1 paket (sudah dipakai)" },
  { value: "2+", label: "≥ 2 paket" },
] as const;

interface QuestionRow {
  id: string;
  subtest: Subtest;
  difficulty: QuestionDifficulty;
  body: string;
  image_url: string | null;
  is_active: boolean;
  updated_at: string;
  topic_name: string | null;
  package_count: number;
  duplicate_count: number;
}

export default async function QuestionsPage({ searchParams }: PageProps<"/admin/soal">) {
  await requireAdmin();
  const sp = await searchParams;
  const q = param(sp.q);
  const subtest = SUBTESTS.find((s) => s === param(sp.subtest)) ?? "";
  const topic = param(sp.topic);
  const status = param(sp.status);
  const paket = param(sp.paket);
  const paketCount = PAKET_COUNT_OPTIONS.some((o) => o.value === param(sp.paket_count)) ? param(sp.paket_count) : "";
  const difficulty = QUESTION_DIFFICULTIES.find((d) => d === param(sp.difficulty)) ?? "";
  const duplikat = param(sp.duplikat) === "1";
  const page = pageParam(sp.page);

  const supabase = await createClient();
  const from = (page - 1) * PAGE_SIZE;
  const [topics, packages, onHold, { data: listData, error }] = await Promise.all([
    listTopics(supabase),
    listPackagesBrief(supabase),
    isTryoutOnHold(),
    supabase.rpc("admin_list_questions", {
      p_q: q ? escapeLike(q) : null,
      p_subtest: subtest || null,
      p_topic: topic || null,
      p_status: status || null,
      p_paket: paket || null,
      p_paket_count: paketCount || null,
      p_difficulty: difficulty || null,
      p_duplicates_only: duplikat,
      p_limit: PAGE_SIZE,
      p_offset: from,
    }),
  ]);

  const parsed = (listData ?? {}) as { total?: number; rows?: QuestionRow[] };
  const rows = parsed.rows ?? [];
  const total = parsed.total ?? 0;

  const qs = (overrides: Record<string, string | number>) => {
    const p = new URLSearchParams();
    const all = {
      q,
      subtest,
      topic,
      status,
      paket,
      paket_count: paketCount,
      difficulty,
      duplikat: duplikat ? "1" : "",
      page,
      ...overrides,
    };
    for (const [k, v] of Object.entries(all)) if (v && !(k === "page" && v === 1)) p.set(k, String(v));
    const s = p.toString();
    return s ? `/admin/soal?${s}` : "/admin/soal";
  };

  return (
    <>
      <PageHeader
        title="Bank Soal"
        description={`${total.toLocaleString("id-ID")} soal sesuai filter.`}
        actions={
          <>
            <Link href="/admin/import/bank" className={buttonClass.secondary}>
              Unduh & ganti massal
            </Link>
            <Link href="/admin/import" className={buttonClass.secondary}>
              Import Excel/CSV
            </Link>
            <Link href={`/admin/soal/baru${subtest ? `?subtest=${subtest}` : ""}`} className={buttonClass.primary}>
              + Tambah soal
            </Link>
          </>
        }
      />

      {param(sp.deleted) && (
        <div className="mb-4">
          <Notice tone="success">Soal dihapus.</Notice>
        </div>
      )}

      <TryoutHoldBanner onHold={onHold} />

      <Card className="mb-4 p-4!">
        <form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1.3fr_1fr_1.3fr_1.2fr_1.1fr_auto]">
          <input name="q" defaultValue={q} placeholder="Cari teks soal…" aria-label="Cari teks soal" className={inputClass} />
          <select name="subtest" defaultValue={subtest} aria-label="Subtes" className={inputClass}>
            <option value="">Semua subtes</option>
            {SUBTESTS.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <select name="topic" defaultValue={topic} aria-label="Sub-materi" className={inputClass}>
            <option value="">Semua sub-materi</option>
            <option value="none">— Tanpa sub-materi —</option>
            {SUBTESTS.map((s) => (
              <optgroup key={s} label={s}>
                {topics
                  .filter((t) => t.subtest === s)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
          <select name="status" defaultValue={status} aria-label="Status" className={inputClass}>
            <option value="">Semua status</option>
            <option value="aktif">Aktif</option>
            <option value="nonaktif">Nonaktif</option>
          </select>
          <select name="paket" defaultValue={paket} aria-label="Paket" className={inputClass}>
            <option value="">Semua paket</option>
            {packages.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
          <select name="paket_count" defaultValue={paketCount} aria-label="Jumlah paket pemakai" className={inputClass}>
            {PAKET_COUNT_OPTIONS.map((o) => (
              <option key={o.value || "all"} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <select name="difficulty" defaultValue={difficulty} aria-label="Tingkat kesulitan" className={inputClass}>
            <option value="">Semua kesulitan</option>
            {QUESTION_DIFFICULTIES.map((d) => (
              <option key={d} value={d}>
                {QUESTION_DIFFICULTY_LABEL[d]}
              </option>
            ))}
          </select>
          <div className="flex gap-2">
            <button type="submit" className={buttonClass.primary}>
              Terapkan
            </button>
            <Link href="/admin/soal" className={buttonClass.ghost}>
              Reset
            </Link>
          </div>
          <div className="flex items-center gap-2 sm:col-span-2 lg:col-span-8">
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm font-medium text-slate-700">
              <input
                type="checkbox"
                name="duplikat"
                value="1"
                defaultChecked={duplikat}
                className="size-4 accent-brand-600"
              />
              <span>Hanya tampilkan soal duplikat (teks sama)</span>
            </label>
          </div>
        </form>
      </Card>

      {duplikat && (
        <div className="mb-4">
          <Notice tone="info">
            Menampilkan soal dengan teks yang sama secara bersebelahan. Periksa jumlah paket yang memakainya, lalu
            klik <strong>Hapus</strong> pada salah satu soal duplikat.
          </Notice>
        </div>
      )}

      {error && <Notice tone="error">Gagal memuat soal. Coba muat ulang halaman.</Notice>}
      {!error && rows.length === 0 && (
        <EmptyState>
          Tidak ada soal yang cocok.{" "}
          <Link href="/admin/soal/baru" className="font-medium text-brand-600">
            Tambah soal pertama
          </Link>{" "}
          atau{" "}
          <Link href="/admin/import" className="font-medium text-brand-600">
            import dari Excel
          </Link>
          .
        </EmptyState>
      )}

      {rows.length > 0 && (
        <QuestionBulkList
          rows={rows.map((r) => ({
            id: r.id,
            subtest: r.subtest,
            difficulty: r.difficulty ?? "sedang",
            excerpt: excerpt(r.body, 220),
            topicName: r.topic_name ?? "Tanpa sub-materi",
            updatedAtLabel: formatDate(r.updated_at),
            packageCount: r.package_count,
            duplicateCount: r.duplicate_count,
            hasImage: Boolean(r.image_url),
            isActive: r.is_active,
          }))}
        />
      )}

      <Pagination page={page} pageCount={Math.ceil(total / PAGE_SIZE)} hrefFor={(p) => qs({ page: p })} />
    </>
  );
}
