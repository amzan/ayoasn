import type { Metadata } from "next";
import Link from "next/link";
import {
  Badge,
  buttonClass,
  Card,
  EmptyState,
  excerpt,
  formatDate,
  inputClass,
  Notice,
  PageHeader,
  Pagination,
  SubtestBadge,
} from "@/components/admin/ui";
import { SUBTESTS } from "@/lib/admin/question-input";
import { escapeLike, listPackagesBrief, listTopics, pageParam, param } from "@/lib/admin/queries";
import { requireAdmin } from "@/lib/auth";
import type { Subtest } from "@/lib/exam/types";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Bank Soal" };

const PAGE_SIZE = 20;

interface QuestionRow {
  id: string;
  subtest: Subtest;
  body: string;
  image_url: string | null;
  is_active: boolean;
  updated_at: string;
  topic: { name: string } | null;
  package_questions?: { count: number }[];
}

export default async function QuestionsPage({ searchParams }: PageProps<"/admin/soal">) {
  await requireAdmin();
  const sp = await searchParams;
  const q = param(sp.q);
  const subtest = SUBTESTS.find((s) => s === param(sp.subtest)) ?? "";
  const topic = param(sp.topic);
  const status = param(sp.status);
  const paket = param(sp.paket);
  const page = pageParam(sp.page);

  const supabase = await createClient();
  const [topics, packages] = await Promise.all([listTopics(supabase), listPackagesBrief(supabase)]);

  const base = "id, subtest, body, image_url, is_active, updated_at, topic:topics(name)";
  let query = supabase
    .from("questions")
    .select(paket ? `${base}, pq:package_questions!inner(package_id)` : `${base}, package_questions(count)`, {
      count: "exact",
    });
  if (paket) query = query.eq("pq.package_id", paket);
  if (subtest) query = query.eq("subtest", subtest);
  if (topic === "none") query = query.is("topic_id", null);
  else if (topic) query = query.eq("topic_id", topic);
  if (status === "aktif") query = query.eq("is_active", true);
  if (status === "nonaktif") query = query.eq("is_active", false);
  if (q) query = query.ilike("body", `%${escapeLike(q)}%`);

  const from = (page - 1) * PAGE_SIZE;
  const { data, count, error } = await query
    .order("updated_at", { ascending: false })
    .order("id")
    .range(from, from + PAGE_SIZE - 1);
  const rows = (data ?? []) as unknown as QuestionRow[];
  const total = count ?? 0;

  const qs = (overrides: Record<string, string | number>) => {
    const p = new URLSearchParams();
    const all = { q, subtest, topic, status, paket, page, ...overrides };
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

      <Card className="mb-4 p-4!">
        <form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1.5fr_1fr_1.5fr_auto]">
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
          <div className="flex gap-2">
            <button type="submit" className={buttonClass.primary}>
              Terapkan
            </button>
            <Link href="/admin/soal" className={buttonClass.ghost}>
              Reset
            </Link>
          </div>
        </form>
      </Card>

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
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`/admin/soal/${r.id}`} className="flex gap-3 p-4 hover:bg-slate-50">
                <div className="pt-0.5">
                  <SubtestBadge subtest={r.subtest} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-sm text-slate-800">{excerpt(r.body, 220)}</p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span>{r.topic?.name ?? "Tanpa sub-materi"}</span>
                    <span aria-hidden>·</span>
                    <span>Diubah {formatDate(r.updated_at)}</span>
                    {r.package_questions && (
                      <>
                        <span aria-hidden>·</span>
                        <span>{r.package_questions[0]?.count ?? 0} paket</span>
                      </>
                    )}
                    {r.image_url && <Badge tone="brand">Gambar</Badge>}
                    {!r.is_active && <Badge tone="amber">Nonaktif</Badge>}
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <Pagination page={page} pageCount={Math.ceil(total / PAGE_SIZE)} hrefFor={(p) => qs({ page: p })} />
    </>
  );
}
