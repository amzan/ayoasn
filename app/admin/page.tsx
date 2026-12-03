import type { Metadata } from "next";
import Link from "next/link";
import { DailyBarChart } from "@/components/admin/DailyBarChart";
import { Card, excerpt, Notice, PageHeader, SubtestBadge } from "@/components/admin/ui";
import type { AdminStats } from "@/lib/admin/types";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Statistik" };

const num = (n: number | null | undefined) => (n ?? 0).toLocaleString("id-ID");

export default async function AdminStatsPage() {
  await requireAdmin();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_stats");
  if (error || !data) {
    return (
      <>
        <PageHeader title="Statistik" />
        <Notice tone="error">Gagal memuat statistik.</Notice>
      </>
    );
  }
  const s = data as AdminStats;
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
          <Card key={t.label} className="!p-4">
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
              <table className="w-full min-w-[560px] text-sm">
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
    </>
  );
}
