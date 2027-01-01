import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { EvaluationSummary, type LatestAttempt } from "@/components/exam/EvaluationSummary";
import { ScoreProgressMonitor } from "@/components/ScoreProgressMonitor";
import { TryoutCard } from "@/components/TryoutCard";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { requireUser } from "@/lib/auth";
import { GAME_URL } from "@/lib/env";
import { messageForCode } from "@/lib/errors";
import { applyFlashSale, getFlashSaleSettings, resolveActiveFlashSale } from "@/lib/flash-sale";
import { syncPendingOrders } from "@/lib/mayar";
import { createClient } from "@/lib/supabase/server";
import { BUNDLE_ID, getBundle, HEMAT_BUNDLE_ID, rupiah } from "@/lib/payments";
import { isTryoutOnHold } from "@/lib/tryout-hold";
import { buyBundle, buyHematBundle } from "../bayar/actions";
import { startExam } from "../ujian/actions";

export const metadata: Metadata = { title: "Dashboard", robots: { index: false, follow: true } };

/** Jumlah paket tryout terbaru di dashboard; sisanya di Katalog Tryout. */
const DASHBOARD_TRYOUTS = 6;

export default function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
        <Suspense fallback={<div className="h-48 animate-pulse rounded-2xl bg-white" />}>
          <DashboardContent searchParams={searchParams} />
        </Suspense>
      </main>
      <SiteFooter />
    </>
  );
}

async function DashboardContent({ searchParams }: { searchParams: PageProps<"/dashboard">["searchParams"] }) {
  const user = await requireUser("/dashboard");
  const { error, bayar } = await searchParams;
  // Cadangan bila webhook Mayar terlambat/gagal: cek order pending milik peserta ini.
  await syncPendingOrders({ userId: user.id });
  const supabase = await createClient();
  const [{ data: pkgs }, { data: open }, { data: done }, { data: access }, { data: orderData }, bundle, hemat, flashSettings] = await Promise.all([
    supabase
      .from("packages")
      .select("id, slug, title, is_premium, is_practice, price, duration_minutes, package_sections(subtest, question_count)")
      .eq("is_published", true)
      .eq("is_event", false) // paket acara hanya lewat halaman acara (/toakbar)
      .order("created_at", { ascending: false }),
    supabase
      .from("attempts")
      .select("id, deadline_at, package:packages(title)")
      .eq("status", "in_progress")
      .eq("user_id", user.id),
    supabase
      .from("attempts")
      .select(
        "id, package_id, status, started_at, submitted_at, score_total, score_twk, score_tiu, score_tkp, blank_count, section_results, passed, package:packages(title, is_practice)",
      )
      .neq("status", "in_progress")
      .eq("user_id", user.id)
      .order("submitted_at", { ascending: false }),
    supabase
      .from("package_access")
      .select("package_id")
      .eq("user_id", user.id)
      .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`),
    supabase
      .from("orders")
      .select("id, amount, status, created_at, confirmed_at, bundle_id, package:packages(title), bundle:bundles(title)")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(20),
    getBundle(supabase),
    getBundle(supabase, HEMAT_BUNDLE_ID),
    getFlashSaleSettings(),
  ]);
  const discountPercent = resolveActiveFlashSale(flashSettings)?.discountPercent ?? 0;
  const onHold = await isTryoutOnHold();
  const owned = new Set((access ?? []).map((a) => a.package_id as string));
  const locked = (p: { id: string; is_premium: boolean }) => p.is_premium && user.role !== "admin" && !owned.has(p.id);
  const orders = (orderData ?? []) as unknown as {
    id: string;
    amount: number;
    status: "pending" | "paid" | "rejected";
    created_at: string;
    confirmed_at: string | null;
    bundle_id: string | null;
    package: { title: string } | null;
    bundle: { title: string } | null;
  }[];
  const ownsBundle = bundle !== null && orders.some((o) => o.bundle_id === BUNDLE_ID && o.status === "paid");
  // Paket hemat ditawarkan selama masih ada isinya yang belum terbuka.
  const offerHemat = hemat !== null && !ownsBundle && [...hemat.packageIds].some((id) => !owned.has(id));
  const allPackages = (pkgs ?? []) as {
    id: string;
    slug: string;
    title: string;
    is_premium: boolean;
    is_practice: boolean;
    price: number | null;
    duration_minutes: number;
    package_sections: { subtest: string; question_count: number }[];
  }[];
  const packages = allPackages.filter((p) => !p.is_practice);
  const practice = allPackages
    .filter((p) => p.is_practice)
    .sort((a, b) => (a.package_sections[0]?.subtest ?? "").localeCompare(b.package_sections[0]?.subtest ?? ""));
  const running = (open ?? []) as unknown as { id: string; package: { title: string } }[];
  const finished = (done ?? []) as unknown as (LatestAttempt & {
    passed: boolean;
    package_id: string;
    score_twk: number | null;
    score_tiu: number | null;
    score_tkp: number | null;
    package: { title: string; is_practice: boolean };
  })[];
  // Statistik & riwayat hanya untuk tryout; hasil latihan tampil di kartu Latihan Materi.
  const history = finished.filter((h) => !h.package.is_practice);
  const progressAttempts = [...history].reverse().map((h) => ({
    id: h.id,
    title: h.package.title,
    submittedAt: h.submitted_at,
    scoreTotal: h.score_total,
    scoreTwk: h.score_twk,
    scoreTiu: h.score_tiu,
    scoreTkp: h.score_tkp,
    passed: h.passed,
  }));
  const lastPractice = new Map<string, (typeof finished)[number]>();
  for (const h of finished) if (h.package.is_practice && !lastPractice.has(h.package_id)) lastPractice.set(h.package_id, h);
  const best = Math.max(0, ...history.map((h) => h.score_total));
  const stats = [
    { label: "Tryout selesai", value: history.length },
    { label: "Skor tertinggi", value: history.length ? best : "–" },
    {
      label: "Rata-rata skor",
      value: history.length ? Math.round(history.reduce((n, h) => n + h.score_total, 0) / history.length) : "–",
    },
    { label: "Lulus ambang batas", value: history.filter((h) => h.passed).length },
  ];
  const fmtDate = (iso: string) =>
    new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeZone: "Asia/Jakarta" }).format(new Date(iso));

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-xl font-bold">Halo, {user.name}!</h1>
        <p className="mt-1 text-sm text-slate-500">{user.email}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href={GAME_URL} className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700">
            Main game Meowi Quest
          </Link>
          <Link
            href="/dashboard/affiliate"
            className="rounded-lg bg-accent-400 px-4 py-2 text-sm font-semibold text-brand-900 hover:bg-accent-300"
          >
            Affiliate: dapatkan komisi
          </Link>
          <form action="/auth/signout" method="post">
            <button
              type="submit"
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Keluar
            </button>
          </form>
        </div>
      </div>

      {onHold && user.role !== "admin" && (
        <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-950">
          Semua paket tryout sedang dalam pemeliharaan sementara (pembaruan soal). Silakan coba beberapa saat lagi.
        </p>
      )}

      {bayar === "sukses" && (
        <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          Terima kasih! Bila paket belum terbuka, tunggu sebentar lalu muat ulang halaman ini.
        </p>
      )}

      {typeof error === "string" && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {messageForCode(error)}
        </p>
      )}

      {running.length > 0 && (
        <section className="rounded-2xl border border-accent-300 bg-accent-50 p-4">
          <h2 className="font-semibold">Ujian yang sedang berjalan</h2>
          <ul className="mt-2 space-y-2">
            {running.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3">
                <span className="text-sm">{r.package.title}</span>
                <Link href={`/ujian/${r.id}`} className="rounded-lg bg-brand-600 px-3 py-1.5 text-sm font-semibold text-white">
                  Lanjutkan
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs text-slate-500">{s.label}</p>
            <p className="mt-1 text-2xl font-bold tabular-nums">{s.value}</p>
          </div>
        ))}
      </section>

      {history[0] && (
        <Suspense fallback={<div className="h-40 animate-pulse rounded-2xl bg-white" />}>
          <EvaluationSummary attempt={history[0]} />
        </Suspense>
      )}

      <ScoreProgressMonitor attempts={progressAttempts} />

      <section>
        <h2 className="mb-3 font-semibold">Paket tryout</h2>
        {bundle && !ownsBundle && user.role !== "admin" && (
          <div className="mb-4 flex flex-col gap-3 rounded-2xl bg-brand-700 p-4 text-white sm:flex-row sm:items-center">
            <div className="flex-1">
              <p className="font-bold">
                {bundle.title} {rupiah(applyFlashSale(bundle.price, discountPercent))}
              </p>
              <p className="text-sm text-brand-100">
                Akses {bundle.packageIds.size} paket soal premium seumur hidup, lengkap dengan peringkat.
                {bundle.events.length > 0 && ` Otomatis terdaftar di ${bundle.events.map((e) => e.title).join(" & ")}.`}
              </p>
            </div>
            <form action={buyBundle}>
              <button type="submit" className="w-full rounded-lg bg-accent-400 px-4 py-2 text-sm font-bold text-brand-900 hover:bg-accent-300">
                Pilih paket
              </button>
            </form>
          </div>
        )}
        {offerHemat && user.role !== "admin" && (
          <div className="mb-4 flex flex-col gap-3 rounded-2xl border border-brand-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center">
            <div className="flex-1">
              <p className="font-bold">
                {hemat.title} {rupiah(applyFlashSale(hemat.price, discountPercent))}
              </p>
              <p className="text-sm text-slate-600">
                Akses {hemat.packageIds.size} tryout premium seumur hidup, lengkap dengan peringkat.
                {hemat.events.length > 0 && ` Otomatis terdaftar di ${hemat.events.map((e) => e.title).join(" & ")}.`}
              </p>
            </div>
            <form action={buyHematBundle}>
              <button type="submit" className="w-full rounded-lg border border-brand-600 px-4 py-2 text-sm font-bold text-brand-700 hover:bg-brand-50">
                Pilih paket
              </button>
            </form>
          </div>
        )}
        {packages.length === 0 && <p className="text-sm text-slate-500">Belum ada paket yang terbit.</p>}
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {packages.slice(0, DASHBOARD_TRYOUTS).map((p) => (
            <TryoutCard key={p.id} p={p} locked={locked(p)} bundle={bundle} discountPercent={discountPercent} back="/dashboard" />
          ))}
        </ul>
        {packages.length > 0 && (
          <Link
            href="/dashboard/katalog"
            className="mt-3 block rounded-xl border border-brand-200 bg-white py-2.5 text-center text-sm font-semibold text-brand-700 hover:bg-brand-50"
          >
            {packages.length > DASHBOARD_TRYOUTS
              ? `Lihat semua ${packages.length} paket di Katalog Tryout →`
              : "Buka Katalog Tryout →"}
          </Link>
        )}
      </section>

      {practice.length > 0 && (
        <section>
          <h2 className="font-semibold">Latihan Materi</h2>
          <p className="mb-3 text-xs text-slate-500">Latihan per materi tanpa timer dan tanpa lock-down, lengkap dengan pembahasan.</p>
          <ul className="grid gap-3 sm:grid-cols-3">
            {practice.map((p) => {
              const subtest = p.package_sections.map((x) => x.subtest).join(" · ");
              const count = p.package_sections.reduce((n, x) => n + x.question_count, 0);
              const last = lastPractice.get(p.id);
              return (
                <li key={p.id} className="flex flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                  <span className="self-start rounded-full bg-brand-50 px-2 py-0.5 text-xs font-bold text-brand-700">{subtest}</span>
                  <p className="mt-2 font-semibold">{p.title}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    {count} soal · tanpa timer{p.is_premium ? " · Premium" : ""}
                  </p>
                  {last && (
                    <p className="mt-1 text-xs text-slate-500">
                      Terakhir: skor <b className="tabular-nums text-slate-700">{last.score_total}</b> ·{" "}
                      <Link href={`/hasil/${last.id}/pembahasan`} className="text-brand-600 hover:underline">
                        Pembahasan
                      </Link>
                    </p>
                  )}
                  {locked(p) ? (
                    <p className="mt-4 rounded-lg bg-slate-100 py-2 text-center text-sm text-slate-500">Khusus Premium</p>
                  ) : (
                    <form action={startExam.bind(null, p.id, "/dashboard")} className="mt-auto pt-4">
                      <button
                        type="submit"
                        className="w-full rounded-lg border border-brand-600 py-2 text-sm font-semibold text-brand-700 hover:bg-brand-50"
                      >
                        {last ? "Latihan lagi" : "Mulai latihan"}
                      </button>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section>
        <h2 className="mb-3 font-semibold">Riwayat tryout</h2>
        {history.length === 0 ? (
          <p className="text-sm text-slate-500">Belum ada tryout yang selesai.</p>
        ) : (
          <ul className="divide-y rounded-2xl border border-slate-200 bg-white shadow-sm">
            {history.map((h) => (
              <li key={h.id} className="flex items-center gap-3 px-4 py-3 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{h.package.title}</p>
                  <p className="text-xs text-slate-500">{fmtDate(h.submitted_at)}</p>
                </div>
                <span className="font-bold tabular-nums">{h.score_total}</span>
                <span className={`text-xs font-semibold ${h.passed ? "text-emerald-700" : "text-red-600"}`}>
                  {h.passed ? "Lulus" : "Belum lulus"}
                </span>
                <Link href={`/hasil/${h.id}`} className="text-brand-600 hover:underline">
                  Hasil
                </Link>
                <Link href={`/hasil/${h.id}/evaluasi`} className="text-brand-600 hover:underline">
                  Evaluasi
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {orders.length > 0 && (
        <section>
          <h2 className="mb-3 font-semibold">Riwayat transaksi</h2>
          <ul className="divide-y rounded-2xl border border-slate-200 bg-white shadow-sm">
            {orders.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{o.bundle?.title ?? o.package?.title ?? "Paket tryout"}</p>
                  <p className="text-xs text-slate-500">
                    {fmtDate(o.created_at)} · No. {o.id.slice(0, 8).toUpperCase()}
                  </p>
                </div>
                <span className="font-semibold tabular-nums">{rupiah(o.amount)}</span>
                {o.status === "paid" ? (
                  <span className="text-xs font-semibold text-emerald-700">Lunas</span>
                ) : o.status === "rejected" ? (
                  <span className="text-xs font-semibold text-red-700">Dibatalkan</span>
                ) : o.confirmed_at ? (
                  <Link href={`/bayar/${o.id}`} className="text-xs font-semibold text-amber-700 hover:underline">
                    Menunggu verifikasi
                  </Link>
                ) : (
                  <Link href={`/bayar/${o.id}`} className="text-xs font-semibold text-brand-600 hover:underline">
                    Menunggu · Bayar
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
