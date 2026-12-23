import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import type { Leaderboard, LeaderboardEntry } from "@/lib/exam/types";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Peringkat", robots: { index: false, follow: true } };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Publik: menampilkan nama lengkap & formasi peserta dari get_leaderboard.
export default function LeaderboardPage({ params }: PageProps<"/peringkat/[id]">) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
        <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-white" />}>
          <Board params={params} />
        </Suspense>
      </main>
      <SiteFooter />
    </>
  );
}

function Row({ e }: { e: LeaderboardEntry }) {
  return (
    <tr className={e.is_me ? "bg-accent-50 font-semibold" : ""}>
      <td className="px-3 py-2 tabular-nums">{e.rank}</td>
      <td className="px-3 py-2">
        {e.name}
        {e.is_me && " (kamu)"}
      </td>
      <td className="px-3 py-2 text-slate-600">{e.formation ?? "–"}</td>
      <td className="hidden px-3 py-2 text-right tabular-nums sm:table-cell">{e.score_twk}</td>
      <td className="hidden px-3 py-2 text-right tabular-nums sm:table-cell">{e.score_tiu}</td>
      <td className="hidden px-3 py-2 text-right tabular-nums sm:table-cell">{e.score_tkp}</td>
      <td className="px-3 py-2 text-right font-bold tabular-nums">{e.score_total}</td>
      <td className="px-3 py-2 text-center">{e.passed ? "✓" : "–"}</td>
    </tr>
  );
}

async function Board({ params }: { params: PageProps<"/peringkat/[id]">["params"] }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();

  const supabase = await createClient();
  const [{ data: pkg }, { data, error }] = await Promise.all([
    supabase.from("packages").select("title").eq("id", id).maybeSingle(),
    supabase.rpc("get_leaderboard", { p_package_id: id, p_limit: 100 }),
  ]);
  if (!pkg) notFound();
  if (error) throw new Error("Gagal memuat peringkat.");
  const lb = data as Leaderboard;
  const meListed = lb.entries.some((e) => e.is_me);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold">Peringkat</h1>
        <p className="text-sm text-slate-500">
          {pkg.title} · {lb.total_participants.toLocaleString("id-ID")} peserta · skor terbaik 10 hari terakhir (reset otomatis tiap 10 hari)
        </p>
      </div>

      {lb.entries.length === 0 ? (
        <p className="rounded-2xl bg-white p-6 text-center text-sm text-slate-500 shadow-sm">Belum ada peserta.</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead className="border-b text-left text-xs text-slate-500">
              <tr>
                <th className="px-3 py-2">#</th>
                <th className="px-3 py-2">Nama Lengkap</th>
                <th className="px-3 py-2">Formasi</th>
                <th className="hidden px-3 py-2 text-right sm:table-cell">TWK</th>
                <th className="hidden px-3 py-2 text-right sm:table-cell">TIU</th>
                <th className="hidden px-3 py-2 text-right sm:table-cell">TKP</th>
                <th className="px-3 py-2 text-right">Total</th>
                <th className="px-3 py-2 text-center">Lulus</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {lb.entries.map((e, i) => (
                <Row key={i} e={e} />
              ))}
              {lb.me && !meListed && <Row e={lb.me} />}
            </tbody>
          </table>
        </div>
      )}

      <Link href="/dashboard" className="inline-block text-sm font-medium text-brand-600 hover:underline">
        ← Ke dashboard
      </Link>
    </div>
  );
}
