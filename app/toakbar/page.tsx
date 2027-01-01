import Link from "next/link";
import { cache, Suspense } from "react";
import { GoogleSignInButton } from "@/components/auth/GoogleSignInButton";
import { LiveRefresh } from "@/components/LiveRefresh";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { SubmitButton } from "@/components/SubmitButton";
import { ToAkbarCountdown } from "@/components/ToAkbarCountdown";
import { getSessionUser } from "@/lib/auth";
import { isSupabaseConfigured } from "@/lib/env";
import { messageForCode } from "@/lib/errors";
import { applyFlashSale, getFlashSaleSettings, resolveActiveFlashSale } from "@/lib/flash-sale";
import { rupiah } from "@/lib/payments";
import {
  type EventAccess,
  type EventBatch,
  type EventStatus,
  formatEventDate,
  formatEventTime,
  getEventAccess,
  getEventStatus,
  listToAkbarBatches,
  TO_AKBAR_ID,
} from "@/lib/events";
import type { Leaderboard } from "@/lib/exam/types";
import { pageMeta } from "@/lib/seo";
import { createClient } from "@/lib/supabase/server";
import { buyBundleById } from "../bayar/actions";
import { startExam } from "../ujian/actions";
import { registerToAkbar } from "./actions";

export const metadata = pageMeta(
  "/toakbar",
  "Tryout Akbar SKD: Tes SKD Online Se-Indonesia",
  "Ikuti Tryout Akbar SKD se-Indonesia secara online: simulasi CAT 110 soal, peringkat langsung, dan diskon untuk semua tryout setelah mengerjakan.",
);

/** Satu panggilan RPC per request untuk batch yang dipilih. */
const loadBatches = cache(async (): Promise<EventBatch[]> => listToAkbarBatches(await createClient()));

const loadEvent = cache(async (batchParam?: string) => {
  const supabase = await createClient();
  const batches = await loadBatches();
  const selected = batches.find((b) => b.id === batchParam) ?? batches[batches.length - 1] ?? null;
  const eventId = selected?.id ?? TO_AKBAR_ID;
  const [ev, access] = await Promise.all([getEventStatus(supabase, eventId), getEventAccess(supabase, eventId)]);
  return { ev, access, batches, batchNumber: selected?.batch_number ?? 1 };
});

const LIVE_REFRESH_MS = 30_000;
const WA_GROUP_URL = "https://chat.whatsapp.com/Dfd5nJstMyN97qssQ728Mz";
const PLACEHOLDER = <div className="h-72 animate-pulse rounded-2xl bg-white/10" />;

export default function ToAkbarPage({ searchParams }: PageProps<"/toakbar">) {
  return (
    <>
      <SiteHeader />
      <main className="flex-1">
        <section className="relative overflow-hidden bg-linear-to-br from-brand-950 via-brand-700 to-brand-400 text-white">
          <div
            aria-hidden
            className="pointer-events-none absolute -left-24 top-0 size-[30rem] rounded-full bg-accent-400/20 blur-3xl"
          />
          <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 sm:py-20 lg:grid-cols-[1.1fr_1fr]">
            <div>
              <p className="mb-3 inline-block rounded-full bg-accent-400 px-3 py-1 text-xs font-bold text-brand-900">
                Se-Indonesia · Serial Batch
              </p>
              <h1 className="text-3xl leading-tight font-extrabold sm:text-5xl">Tryout Akbar SKD</h1>
              <p className="mt-2 text-xl font-semibold text-accent-300 sm:text-2xl">Tes SKD Online Se-Indonesia</p>
              <p className="mt-4 max-w-xl text-brand-100">
                Uji kesiapanmu bersama peserta dari seluruh Indonesia dalam simulasi CAT SKD: 110 soal TWK, TIU, dan TKP
                dalam 100 menit. Peringkat tampil secara langsung, dan peserta yang menyelesaikan tryout mendapat
                diskon untuk semua tryout di AyoASN.
              </p>
              <Suspense fallback={null}>
                <BatchSwitcher searchParams={searchParams} />
              </Suspense>
            </div>
            <Suspense fallback={PLACEHOLDER}>
              <RegistrationPanel searchParams={searchParams} />
            </Suspense>
          </div>
        </section>

        <Suspense fallback={null}>
          <BundleBenefits searchParams={searchParams} />
        </Suspense>

        <section className="mx-auto max-w-6xl px-4 py-14">
          <h2 className="text-2xl font-bold">Cara ikut</h2>
          <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-slate-100" />}>
            <HowToJoin searchParams={searchParams} />
          </Suspense>
        </section>

        <section className="bg-white">
          <div className="mx-auto max-w-3xl px-4 py-14">
            <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-slate-100" />}>
              <LiveLeaderboard searchParams={searchParams} />
            </Suspense>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}

async function BatchSwitcher({ searchParams }: { searchParams: PageProps<"/toakbar">["searchParams"] }) {
  const params = await searchParams;
  const batchParam = typeof params.batch === "string" ? params.batch : undefined;
  const { ev, batches } = await loadEvent(batchParam);
  if (batches.length <= 1) return null;

  return (
    <nav aria-label="Pilih batch Tryout Akbar" className="mt-6 flex flex-wrap gap-2">
      {batches.map((b) => {
        const active = b.id === ev?.id;
        return (
          <Link
            key={b.id}
            href={`/toakbar?batch=${encodeURIComponent(b.id)}`}
            aria-current={active ? "page" : undefined}
            className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
              active
                ? "bg-accent-400 text-brand-950 shadow-sm"
                : "border border-white/30 bg-white/10 text-white hover:bg-white/20"
            }`}
          >
            Batch #{b.batch_number}
          </Link>
        );
      })}
    </nav>
  );
}

async function RegistrationPanel({ searchParams }: { searchParams: PageProps<"/toakbar">["searchParams"] }) {
  const params = await searchParams;
  const batchParam = typeof params.batch === "string" ? params.batch : undefined;
  const { ev, access, batchNumber } = await loadEvent(batchParam);
  if (!ev) {
    return <Card>Informasi Tryout Akbar segera hadir.</Card>;
  }
  const left = Math.max(0, ev.quota - ev.registered);
  const error = typeof params.error === "string" ? params.error : null;

  return (
    <Card>
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-bold text-brand-700">
          Batch #{batchNumber}
        </span>
        <span className="text-xs font-medium text-slate-500">{ev.title}</span>
      </div>
      <dl className="grid grid-cols-2 gap-4 text-sm">
        <div className="col-span-2">
          <dt className="text-slate-500">Jadwal</dt>
          <dd className="text-lg font-bold text-slate-900">{formatEventDate(ev.starts_at)}</dd>
          <dd className="font-semibold text-brand-700">
            Dibuka {formatEventTime(ev.starts_at)}–{formatEventTime(ev.ends_at)} WIB
          </dd>
        </div>
        <div>
          <dt className="text-slate-500">Peserta terdaftar</dt>
          <dd className="text-lg font-bold tabular-nums text-slate-900">
            {ev.registered.toLocaleString("id-ID")}/{ev.quota.toLocaleString("id-ID")}
          </dd>
        </div>
        <div>
          <dt className="text-slate-500">{access.bundleOnly ? "Syarat ikut" : "Sisa kuota"}</dt>
          <dd className="text-lg font-bold tabular-nums text-slate-900">
            {access.bundleOnly ? "Pembeli paket" : `${left.toLocaleString("id-ID")} kursi`}
          </dd>
        </div>
      </dl>
      {!access.bundleOnly && (
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100" aria-hidden>
          <div
            className="h-full rounded-full bg-accent-400"
            style={{ width: `${Math.min(100, (ev.registered / ev.quota) * 100)}%` }}
          />
        </div>
      )}

      <ToAkbarCountdown phase={ev.phase} startsAt={ev.starts_at} endsAt={ev.ends_at} nowMs={new Date().getTime()} />

      {error && (
        <p role="alert" className="mt-5 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {messageForCode(error)}
        </p>
      )}
      {params.daftar === "ok" && ev.me?.registered && !error && (
        <p role="status" className="mt-5 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700">
          Pendaftaran berhasil. Sampai jumpa di Tryout Akbar!
        </p>
      )}

      <div className="mt-5">
        <Action ev={ev} access={access} full={left === 0} />
      </div>
      {ev.me?.registered && (
        <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/80 p-3.5 text-sm">
          <p className="font-bold text-emerald-950">Grup WhatsApp Peserta Tryout Akbar</p>
          <p className="mt-0.5 text-xs text-emerald-800">
            Gabung untuk info pengingat jadwal dan koordinasi peserta terdaftar.
          </p>
          <a
            href={WA_GROUP_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-2.5 inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700"
          >
            Gabung Grup WhatsApp ↗
          </a>
        </div>
      )}
      {/* Tombol mulai muncul sendiri saat acara dibuka. */}
      {ev.phase === "upcoming" && <LiveRefresh at={ev.starts_at} />}
    </Card>
  );
}

/** Keuntungan membeli paket untuk ikut acara khusus pembeli; disembunyikan bagi yang sudah terdaftar. */
async function BundleBenefits({ searchParams }: { searchParams: PageProps<"/toakbar">["searchParams"] }) {
  const params = await searchParams;
  const { ev, access } = await loadEvent(typeof params.batch === "string" ? params.batch : undefined);
  if (!ev || !access.bundleOnly || access.forSale.length === 0 || ev.phase === "ended" || ev.me?.registered) return null;
  const flash = resolveActiveFlashSale(await getFlashSaleSettings());
  const sale = (n: number) => (flash ? applyFlashSale(n, flash.discountPercent) : n);
  const names = access.forSale.map((b) => b.title).join(" atau ");

  const benefits = [
    {
      t: `Otomatis terdaftar di ${ev.title}`,
      b: `Begitu pembayaran lunas, kursimu aman. Acaranya ${formatEventDate(ev.starts_at)}, pukul ${formatEventTime(ev.starts_at)}–${formatEventTime(ev.ends_at)} WIB.`,
    },
    { t: "Peringkat langsung se-Indonesia", b: "Lihat posisimu di antara semua peserta Tryout Akbar selama acara berlangsung." },
    { t: "Tryout premium seumur hidup", b: "Semua tryout di dalam paket bisa dikerjakan kapan saja, tanpa batas waktu akses." },
    { t: "Pembahasan setiap soal", b: "Nilai TWK, TIU, dan TKP dihitung otomatis, lengkap dengan pembahasan setelah selesai." },
    ...(ev.discount_percent > 0 && ev.discount_until
      ? [
          {
            t: `Diskon ${ev.discount_percent}% untuk pembelian berikutnya`,
            b: `Aktif otomatis setelah menyelesaikan Tryout Akbar, sampai ${formatEventDate(ev.discount_until)}.`,
          },
        ]
      : []),
    { t: "Bonus Catatan SKD CPNS 2026", b: "Ebook materi dan template Excel pencatat kemajuan, bisa langsung diunduh setelah lunas." },
  ];

  return (
    <section aria-labelledby="benefit-heading" className="border-b border-accent-200 bg-accent-50">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-14 lg:grid-cols-[1.4fr_1fr] lg:items-start">
        <div>
          <h2 id="benefit-heading" className="text-2xl font-bold text-brand-900">
            Beli {names}, langsung ikut {ev.title}
          </h2>
          <ul className="mt-6 grid gap-x-6 gap-y-5 sm:grid-cols-2">
            {benefits.map((x) => (
              <li key={x.t} className="flex gap-3">
                <span
                  aria-hidden
                  className="grid size-6 shrink-0 place-items-center rounded-full bg-emerald-100 text-sm font-bold text-emerald-700"
                >
                  ✓
                </span>
                <div>
                  <h3 className="font-semibold text-slate-900">{x.t}</h3>
                  <p className="mt-1 text-sm text-slate-600">{x.b}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="space-y-4">
          {access.forSale.map((b) => {
            const price = sale(b.price);
            // Pembanding harga hanya bila semua isinya memang dijual satuan dan totalnya lebih mahal.
            const separately = b.tryouts.every((t) => t.price) ? sale(b.tryouts.reduce((n, t) => n + (t.price ?? 0), 0)) : 0;
            return (
              <div key={b.id} className="rounded-2xl border border-accent-200 bg-white p-5 shadow-sm">
                <h3 className="font-semibold">{b.title}</h3>
                <div className="mt-1 flex flex-wrap items-baseline gap-2">
                  <p className="text-3xl font-extrabold text-slate-900">{rupiah(price)}</p>
                  {!flash && b.earlyBirdActive && b.regularPrice > price && (
                    <>
                      <span className="text-sm text-slate-400 line-through">{rupiah(b.regularPrice)}</span>
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-extrabold text-amber-900">
                        Early Bird
                      </span>
                    </>
                  )}
                </div>
                {separately > price && (
                  <p className="mt-1 text-sm text-slate-600">
                    Kalau dibeli satuan: <s>{rupiah(separately)}</s>
                  </p>
                )}
                <p className="mt-4 text-sm font-semibold">Yang kamu dapat:</p>
                <ul className="mt-2 space-y-1 text-sm text-slate-700">
                  <li className="font-semibold text-brand-700">✓ {ev.title}</li>
                  {b.tryouts.map((t) => (
                    <li key={t.title}>✓ {t.title}</li>
                  ))}
                  {b.grantsNewPackages && <li>✓ Tryout yang ditambahkan ke paket ini nanti</li>}
                </ul>
              </div>
            );
          })}
          {ev.me ? (
            <BundleAccess eventId={ev.id} access={access} />
          ) : (
            <Link
              href={`/login?next=${encodeURIComponent(`/toakbar?batch=${ev.id}`)}`}
              className="block rounded-xl bg-brand-600 px-5 py-3 text-center font-bold text-white hover:bg-brand-700"
            >
              Masuk untuk membeli
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}

/** Acara khusus pembeli paket: beli bundelnya, atau langsung daftar bila sudah pernah membelinya. */
async function BundleAccess({ eventId, access }: { eventId: string; access: EventAccess }) {
  const [supabase, user, flashSettings] = await Promise.all([createClient(), getSessionUser(), getFlashSaleSettings()]);
  const { data: owned } =
    user && access.bundleIds.length
      ? await supabase
          .from("orders")
          .select("id")
          .eq("user_id", user.id)
          .eq("status", "paid")
          .in("bundle_id", access.bundleIds)
          .limit(1)
      : { data: null };
  const buttonClass =
    "w-full rounded-xl bg-accent-400 px-5 py-3 font-bold text-brand-900 shadow hover:bg-accent-300 disabled:opacity-60";

  if (owned?.length) {
    return (
      <form action={registerToAkbar.bind(null, eventId)} className="space-y-2">
        <p className="text-sm text-slate-700">Kamu sudah membeli paketnya. Tinggal daftar untuk mengamankan kursimu.</p>
        <SubmitButton pendingText="Mendaftarkan…" className={buttonClass}>
          Daftar sekarang
        </SubmitButton>
      </form>
    );
  }
  if (access.forSale.length === 0) {
    return <p className="text-sm text-slate-700">Pendaftaran segera dibuka. Cek lagi halaman ini nanti.</p>;
  }
  const flash = resolveActiveFlashSale(flashSettings);
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-700">
        Beli paket di bawah ini untuk ikut. Setelah pembayaran lunas, kamu otomatis terdaftar.
      </p>
      {access.forSale.map((b) => (
        <form key={b.id} action={buyBundleById.bind(null, b.id)}>
          <SubmitButton pendingText="Membuat pesanan…" className={buttonClass}>
            Beli {b.title} {rupiah(flash ? applyFlashSale(b.price, flash.discountPercent) : b.price)}
          </SubmitButton>
        </form>
      ))}
    </div>
  );
}

function Action({ ev, access, full }: { ev: EventStatus; access: EventAccess; full: boolean }) {
  const me = ev.me;
  const until = ev.discount_until ? `${formatEventDate(ev.discount_until)} pukul ${formatEventTime(ev.discount_until)} WIB` : null;

  if (me?.attempt_id && me.attempt_status !== "in_progress") {
    return (
      <div className="space-y-3">
        <p className="text-sm text-slate-700">Kamu sudah menyelesaikan Tryout Akbar. Terima kasih sudah ikut!</p>
        {me.discount_percent > 0 && (
          <p className="rounded-lg bg-accent-50 px-3 py-2 text-sm text-brand-900">
            <strong>Diskon {me.discount_percent}% aktif</strong> untuk semua tryout
            {until && <> sampai {until}</>}. Potongan terpasang otomatis saat pembayaran.
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/hasil/${me.attempt_id}`}
            className="rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-brand-700"
          >
            Lihat hasil
          </Link>
          <Link
            href="/dashboard/katalog"
            className="rounded-xl bg-accent-400 px-4 py-2.5 text-sm font-bold text-brand-900 hover:bg-accent-300"
          >
            Pakai diskon
          </Link>
        </div>
      </div>
    );
  }

  if (ev.phase === "ended") {
    return <p className="text-sm text-slate-700">{ev.title} sudah berakhir. Lihat hasil akhirnya di peringkat di bawah.</p>;
  }

  if (!me) {
    const loginNext = `/toakbar?batch=${encodeURIComponent(ev.id)}`;
    return (
      <div className="space-y-2">
        <p className="text-sm font-medium text-slate-700">Masuk dengan akun Google kamu untuk mendaftar.</p>
        <GoogleSignInButton next={loginNext} disabled={!isSupabaseConfigured} />
      </div>
    );
  }

  if (!me.registered) {
    if (access.bundleOnly) return <BundleAccess eventId={ev.id} access={access} />;
    if (full) return <p className="text-sm font-semibold text-red-700">Maaf, kuota peserta sudah penuh.</p>;
    return (
      <form action={registerToAkbar.bind(null, ev.id)}>
        <SubmitButton
          pendingText="Mendaftarkan…"
          className="w-full rounded-xl bg-accent-400 px-5 py-3 font-bold text-brand-900 shadow hover:bg-accent-300 disabled:opacity-60"
        >
          Daftar sekarang (gratis)
        </SubmitButton>
      </form>
    );
  }

  if (ev.phase === "upcoming") {
    return (
      <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">
        <strong>Kamu sudah terdaftar.</strong> Tombol mulai muncul di halaman ini pada {formatEventDate(ev.starts_at)} pukul{" "}
        {formatEventTime(ev.starts_at)} WIB.
      </p>
    );
  }

  if (!ev.package_id) {
    return <p className="text-sm text-slate-700">Soal sedang disiapkan. Muat ulang halaman ini sebentar lagi.</p>;
  }
  const backUrl = `/toakbar?batch=${encodeURIComponent(ev.id)}`;
  return (
    <form action={startExam.bind(null, ev.package_id, backUrl)}>
      <SubmitButton
        pendingText="Menyiapkan soal…"
        className="w-full rounded-xl bg-accent-400 px-5 py-3 font-bold text-brand-900 shadow hover:bg-accent-300 disabled:opacity-60"
      >
        {me.attempt_status === "in_progress" ? "Lanjutkan Tryout Akbar" : "Mulai Tryout Akbar"}
      </SubmitButton>
      <p className="mt-2 text-center text-xs text-slate-500">110 soal · 100 menit · satu kali kesempatan</p>
    </form>
  );
}

async function HowToJoin({ searchParams }: { searchParams: PageProps<"/toakbar">["searchParams"] }) {
  const params = await searchParams;
  const batchParam = typeof params.batch === "string" ? params.batch : undefined;
  const { ev, access } = await loadEvent(batchParam);
  if (!ev) return null;
  const when = `${formatEventDate(ev.starts_at)}, dibuka pukul ${formatEventTime(ev.starts_at)}–${formatEventTime(ev.ends_at)} WIB`;
  const discount = ev.discount_percent > 0 && ev.discount_until ? ev.discount_percent : 0;
  const steps = [
    { t: "Masuk dengan Google", b: "Login memakai akun Google masing-masing. Satu akun untuk satu peserta." },
    access.bundleOnly
      ? {
          t: "Beli paket",
          b: `${access.forSale.length ? `Beli ${access.forSale.map((b) => b.title).join(" atau ")}` : "Beli paketnya"}. Setelah lunas, kamu otomatis terdaftar.`,
        }
      : {
          t: "Daftar",
          b: `Klaim kursimu sebelum kuota ${ev.quota.toLocaleString("id-ID")} peserta habis. Pendaftaran gratis.`,
        },
    { t: "Kerjakan tepat waktu", b: `${when}. Satu kali kesempatan, 100 menit sejak mulai.` },
    {
      t: discount ? "Cek peringkat & klaim diskon" : "Cek peringkat",
      b: discount ? `Lihat posisimu di peringkat langsung, lalu nikmati diskon ${discount}%.` : "Lihat posisimu di peringkat langsung.",
    },
  ];

  return (
    <>
      <ol className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map((s, i) => (
          <li key={s.t} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <span className="flex size-8 items-center justify-center rounded-full bg-brand-600 text-sm font-bold text-white">
              {i + 1}
            </span>
            <h3 className="mt-3 font-semibold">{s.t}</h3>
            <p className="mt-2 text-sm text-slate-600">{s.b}</p>
          </li>
        ))}
      </ol>

      {discount > 0 && ev.discount_until && (
        <div className="mt-8 rounded-2xl border border-accent-200 bg-accent-50 p-5 sm:p-6">
          <h3 className="text-lg font-bold text-brand-900">Bonus diskon {discount}% untuk semua tryout</h3>
          <p className="mt-2 text-sm text-slate-700">
            Setelah selesai mengerjakan Tryout Akbar, kamu otomatis mendapat potongan {discount}% untuk pembelian semua
            tryout di AyoASN, baik paket satuan maupun bundel. Tidak perlu kode promo: diskon langsung terpotong di
            halaman pembayaran, berlaku sampai {formatEventDate(ev.discount_until)} pukul {formatEventTime(ev.discount_until)}{" "}
            WIB.
          </p>
        </div>
      )}
    </>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return <div className="rounded-2xl bg-white p-6 text-slate-900 shadow-xl sm:p-7">{children}</div>;
}

async function LiveLeaderboard({ searchParams }: { searchParams: PageProps<"/toakbar">["searchParams"] }) {
  const params = await searchParams;
  const batchParam = typeof params.batch === "string" ? params.batch : undefined;
  const { ev } = await loadEvent(batchParam);
  const live = ev?.phase === "open";
  let lb: Leaderboard | null = null;
  if (ev?.package_id) {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("get_leaderboard", { p_package_id: ev.package_id, p_limit: 50 });
    if (error) throw new Error("Gagal memuat peringkat.");
    lb = data as Leaderboard;
  }
  const meListed = lb?.entries.some((e) => e.is_me);

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-2xl font-bold">Peringkat langsung</h2>
        {live && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-2.5 py-1 text-xs font-bold text-red-600">
            <span className="size-2 animate-pulse rounded-full bg-red-500" />
            LIVE
          </span>
        )}
      </div>
      <p className="mt-1 text-sm text-slate-500">
        {lb
          ? `${lb.total_participants.toLocaleString("id-ID")} peserta selesai · diperbarui otomatis selama acara berlangsung`
          : "Peringkat tampil di sini begitu Tryout Akbar dimulai."}
      </p>

      {lb && lb.entries.length > 0 && (
        <div className="mt-5 overflow-x-auto rounded-2xl border border-slate-200">
          <table className="w-full text-sm">
            <thead className="border-b bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th className="px-3 py-2">#</th>
                <th className="px-3 py-2">Nama Lengkap</th>
                <th className="px-3 py-2">Formasi</th>
                <th className="hidden px-3 py-2 text-right sm:table-cell">TWK</th>
                <th className="hidden px-3 py-2 text-right sm:table-cell">TIU</th>
                <th className="hidden px-3 py-2 text-right sm:table-cell">TKP</th>
                <th className="px-3 py-2 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {[...lb.entries, ...(lb.me && !meListed ? [lb.me] : [])].map((e, i) => (
                <tr key={i} className={e.is_me ? "bg-accent-50 font-semibold" : ""}>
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
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {lb && lb.entries.length === 0 && (
        <p className="mt-5 rounded-2xl bg-slate-50 p-6 text-center text-sm text-slate-500">Belum ada peserta yang selesai.</p>
      )}
      {live && <LiveRefresh intervalMs={LIVE_REFRESH_MS} />}
    </div>
  );
}
