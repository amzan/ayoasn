import type { Metadata } from "next";
import Link from "next/link";
import { DailyBarChart } from "@/components/admin/DailyBarChart";
import { Badge, buttonClass, Card, excerpt, inputClass, Notice, PageHeader, Pagination, SubtestBadge } from "@/components/admin/ui";
import { pageParam, param } from "@/lib/admin/queries";
import type { AdminStats } from "@/lib/admin/types";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Statistik" };

const num = (n: number | null | undefined) => (n ?? 0).toLocaleString("id-ID");
const HISTORY_PAGE_SIZE = 50;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

interface DailyAttemptRow {
  attempt_id: string;
  package_id: string;
  package_title: string;
  is_practice: boolean;
  user_name: string;
  user_email: string;
  finished_at: string;
  score_total: number | null;
  score_twk: number | null;
  score_tiu: number | null;
  score_tkp: number | null;
  passed: boolean | null;
  status: string;
}

interface DailyAttemptHistory {
  date: string;
  today: string;
  total: number;
  rows: DailyAttemptRow[];
}

function shiftIsoDate(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

function formatLongDateWib(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

function formatTimeWib(iso: string): string {
  return new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  }).format(new Date(iso));
}

export default async function AdminStatsPage({ searchParams }: PageProps<"/admin">) {
  await requireAdmin();
  const sp = await searchParams;
  const rawDate = param(sp.date);
  const selectedDate = DATE_RE.test(rawDate) ? rawDate : null;
  const page = pageParam(sp.page);

  const supabase = await createClient();
  const [{ data, error }, { data: historyData, error: historyError }] = await Promise.all([
    supabase.rpc("admin_stats"),
    supabase.rpc("admin_daily_attempt_history", {
      p_date: selectedDate,
      p_limit: HISTORY_PAGE_SIZE,
      p_offset: (page - 1) * HISTORY_PAGE_SIZE,
    }),
  ]);

  if (error || !data) {
    return (
      <>
        <PageHeader title="Statistik" />
        <Notice tone="error">Gagal memuat statistik.</Notice>
      </>
    );
  }
  const s = data as AdminStats;
  const history = (historyData ?? null) as DailyAttemptHistory | null;
  const activeDate = history?.date ?? selectedDate ?? "";
  const todayDate = history?.today ?? activeDate;
  const isToday = activeDate !== "" && activeDate === todayDate;
  const prevDate = activeDate ? shiftIsoDate(activeDate, -1) : "";
  const nextDate = activeDate ? shiftIsoDate(activeDate, 1) : "";
  const canNext = activeDate !== "" && activeDate < todayDate;
  const historyTotal = history?.total ?? 0;
  const historyPageCount = Math.max(1, Math.ceil(historyTotal / HISTORY_PAGE_SIZE));

  const historyHref = (d: string, p = 1) => {
    const qs = new URLSearchParams();
    if (d && d !== todayDate) qs.set("date", d);
    if (p > 1) qs.set("page", String(p));
    const q = qs.toString();
    return q ? `/admin?${q}#riwayat` : "/admin#riwayat";
  };

  const passRate = s.attempts.finished ? Math.round((s.attempts.passed / s.attempts.finished) * 1000) / 10 : null;
  const attempts14 = s.daily.reduce((n, d) => n + d.attempts, 0);
  const users14 = s.daily.reduce((n, d) => n + d.new_users, 0);

  const tiles = [
    { label: "Pengguna", value: num(s.users), sub: `+${num(s.new_users_7d)} dalam 7 hari` },
    { label: "Tryout selesai", value: num(s.attempts.finished), sub: `${num(s.attempts.in_progress)} sedang berjalan` },
    {
      label: "Tingkat kelulusan",
      value: passRate == null ? "–" : `${passRate.toLocaleString("id-ID")}%`,
      sub: s.attempts.avg_total == null ? "belum ada data" : `rata-rata skor ${s.attempts.avg_total.toLocaleString("id-ID")}`,
    },
    {
      label: "Soal aktif",
      value: num(s.questions.TWK + s.questions.TIU + s.questions.TKP),
      sub: `TWK ${num(s.questions.TWK)} · TIU ${num(s.questions.TIU)} · TKP ${num(s.questions.TKP)}`,
    },
    { label: "Paket terbit", value: `${num(s.packages.published)}/${num(s.packages.total)}`, sub: `${num(s.packages.premium)} premium` },
  ];

  return (
    <>
      <PageHeader title="Statistik" description="Ringkasan aktivitas peserta dan bank soal." />

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
        {tiles.map((t) => (
          <Card key={t.label} className="p-4!">
            <p className="text-xs font-medium text-slate-500">{t.label}</p>
            <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">{t.value}</p>
            <p className="mt-0.5 text-xs text-slate-500">{t.sub}</p>
          </Card>
        ))}
      </div>

      <Card className="mb-6">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold">Tryout selesai per hari · 14 hari terakhir</h2>
          <p className="text-sm text-slate-500">
            {num(attempts14)} tryout · {num(users14)} pengguna baru
          </p>
        </div>
        <DailyBarChart data={s.daily.map((d) => ({ date: d.date, value: d.attempts }))} valueLabel="tryout selesai" />
      </Card>

      <div className="grid gap-6 xl:grid-cols-[3fr_2fr]">
        <Card>
          <h2 className="mb-3 font-semibold">Per paket</h2>
          {s.by_package.length === 0 ? (
            <p className="text-sm text-slate-500">Belum ada tryout yang selesai.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-140 text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                    <th className="py-2 pr-3 font-medium">Paket</th>
                    <th className="py-2 pr-3 text-right font-medium">Percobaan</th>
                    <th className="py-2 pr-3 text-right font-medium">Peserta</th>
                    <th className="py-2 pr-3 text-right font-medium">Rata-rata (TWK/TIU/TKP)</th>
                    <th className="py-2 pr-3 text-right font-medium">Terbaik</th>
                    <th className="py-2 text-right font-medium">Lulus</th>
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {s.by_package.map((p) => (
                    <tr key={p.id} className="border-b border-slate-100 last:border-0">
                      <td className="py-2 pr-3">
                        <Link href={`/admin/paket/${p.id}`} className="font-medium text-slate-800 hover:text-brand-600">
                          {p.title}
                        </Link>
                      </td>
                      <td className="py-2 pr-3 text-right">{num(p.attempts)}</td>
                      <td className="py-2 pr-3 text-right">{num(p.participants)}</td>
                      <td className="py-2 pr-3 text-right">
                        <span className="font-semibold">{p.avg_total ?? "–"}</span>{" "}
                        <span className="text-xs text-slate-500">
                          ({p.avg_twk ?? "–"}/{p.avg_tiu ?? "–"}/{p.avg_tkp ?? "–"})
                        </span>
                      </td>
                      <td className="py-2 pr-3 text-right">{p.best_total ?? "–"}</td>
                      <td className="py-2 text-right">{p.pass_rate == null ? "–" : `${p.pass_rate}%`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card>
          <h2 className="font-semibold">Soal TWK/TIU tersulit</h2>
          <p className="mb-3 text-xs text-slate-500">Persentase benar terendah dari peserta yang menjawab (min. 5 jawaban).</p>
          {s.hardest.length === 0 ? (
            <p className="text-sm text-slate-500">Belum cukup data.</p>
          ) : (
            <ol className="space-y-2">
              {s.hardest.map((h) => (
                <li key={h.id}>
                  <Link href={`/admin/soal/${h.id}`} className="flex items-start gap-2 rounded-lg p-1 hover:bg-slate-50">
                    <SubtestBadge subtest={h.subtest} />
                    <span className="min-w-0 flex-1 text-sm text-slate-700">{excerpt(h.body, 90)}</span>
                    <span className="shrink-0 text-right text-sm tabular-nums">
                      <span className="font-semibold">{h.correct_rate}%</span>
                      <span className="block text-xs text-slate-500">{h.answered} jawaban</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>

      <div id="riwayat" className="mt-6 scroll-mt-16">
        <Card>
          <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-semibold">Riwayat pengerjaan tryout harian</h2>
                {isToday && <Badge tone="green">Hari ini</Badge>}
              </div>
              <p className="mt-0.5 text-sm text-slate-500">
                {activeDate ? formatLongDateWib(activeDate) : "Hari ini"} ·{" "}
                <strong className="font-semibold text-slate-700">{num(historyTotal)}</strong> tryout selesai
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {prevDate && (
                <Link href={historyHref(prevDate)} className={buttonClass.secondary}>
                  ← Hari sebelumnya
                </Link>
              )}
              <form action="/admin#riwayat" className="flex items-center gap-1.5">
                <input
                  type="date"
                  name="date"
                  defaultValue={activeDate}
                  max={todayDate}
                  aria-label="Pilih tanggal riwayat tryout"
                  className={`${inputClass} w-auto py-1.5! text-xs!`}
                />
                <button type="submit" className={buttonClass.secondary}>
                  Lihat
                </button>
              </form>
              {canNext && (
                <Link href={historyHref(nextDate)} className={buttonClass.secondary}>
                  Hari berikutnya →
                </Link>
              )}
              {!isToday && todayDate && (
                <Link href={historyHref(todayDate)} className={buttonClass.primary}>
                  Hari ini
                </Link>
              )}
            </div>
          </div>

          {historyError && <Notice tone="error">Gagal memuat riwayat pengerjaan harian.</Notice>}
          {!historyError && (!history || history.rows.length === 0) && (
            <p className="py-6 text-center text-sm text-slate-500">
              Belum ada tryout yang selesai pada tanggal ini.
            </p>
          )}

          {!historyError && history && history.rows.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full min-w-160 text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                    <th className="py-2 pr-3 font-medium">Jam (WIB)</th>
                    <th className="py-2 pr-3 font-medium">Tryout / Paket</th>
                    <th className="py-2 pr-3 font-medium">Peserta</th>
                    <th className="py-2 pr-3 text-right font-medium">Skor</th>
                    <th className="py-2 text-right font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {history.rows.map((r) => (
                    <tr key={r.attempt_id}>
                      <td className="whitespace-nowrap py-2.5 pr-3 font-medium tabular-nums text-slate-700">
                        {formatTimeWib(r.finished_at)} WIB
                      </td>
                      <td className="py-2.5 pr-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            href={`/admin/paket/${r.package_id}`}
                            className="font-medium text-slate-900 hover:text-brand-600"
                          >
                            {r.package_title}
                          </Link>
                          {r.is_practice && <Badge tone="accent">Latihan</Badge>}
                        </div>
                      </td>
                      <td className="py-2.5 pr-3">
                        <div className="font-medium text-slate-800">{r.user_name}</div>
                        <div className="text-xs text-slate-500">{r.user_email}</div>
                      </td>
                      <td className="whitespace-nowrap py-2.5 pr-3 text-right tabular-nums">
                        <span className="font-bold text-slate-900">{r.score_total ?? "–"}</span>{" "}
                        <span className="text-xs text-slate-500">
                          ({r.score_twk ?? "–"}/{r.score_tiu ?? "–"}/{r.score_tkp ?? "–"})
                        </span>
                      </td>
                      <td className="whitespace-nowrap py-2.5 text-right">
                        <div className="inline-flex items-center gap-2">
                          {r.passed === true ? (
                            <Badge tone="green">Lulus</Badge>
                          ) : r.passed === false ? (
                            <Badge tone="slate">Belum lulus</Badge>
                          ) : (
                            <Badge tone="slate">Selesai</Badge>
                          )}
                          <Link
                            href={`/hasil/${r.attempt_id}`}
                            className="text-xs font-medium text-brand-600 hover:underline"
                          >
                            Hasil ↗
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <Pagination
            page={page}
            pageCount={historyPageCount}
            hrefFor={(p) => historyHref(activeDate, p)}
          />
        </Card>
      </div>
    </>
  );
}
