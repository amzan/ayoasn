import type { Metadata } from "next";
import { io } from "next/cache";
import Link from "next/link";
import { Suspense } from "react";
import { type Activity, ActivityToast } from "@/components/ActivityToast";
import { AutoSlider } from "@/components/AutoSlider";
import { FlashSaleBanner } from "@/components/FlashSaleBanner";
import { FreeEbookSection } from "@/components/FreeEbookSection";
import { GameAdStrip } from "@/components/GameAdStrip";
import { GameBanner } from "@/components/GameBanner";
import { HeroSlideshow } from "@/components/HeroSlideshow";
import { IndonesiaDotMap } from "@/components/IndonesiaDotMap";
import { JsonLd } from "@/components/JsonLd";
import { Parallax } from "@/components/Parallax";
import { SITE_URL } from "@/lib/env";
import { formatEventTime, getEventAccess, getEventStatus, getLatestToAkbarId } from "@/lib/events";
import { applyFlashSale, getFlashSaleSettings, resolveActiveFlashSale } from "@/lib/flash-sale";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { BUNDLE_ID, listActiveBundles, rupiah } from "@/lib/payments";
import { TIME_RUSH_SECONDS, TIME_RUSH_TESTS } from "@/lib/time-rush";
import { createClient } from "@/lib/supabase/server";
import { buyBundleById, buyPackage } from "./bayar/actions";
import { startExam } from "./ujian/actions";

const FEATURES = [
  { title: "Seperti CAT sungguhan", body: "Timer dari server, panel nomor soal, tanda ragu-ragu, dan simpan otomatis setiap jawaban." },
  { title: "Penilaian resmi", body: "Skor TWK, TIU, dan TKP (bobot 1–5) dihitung otomatis dengan ambang batas per subtes." },
  { title: "Pembahasan lengkap", body: "Lihat kunci, bobot TKP, dan penjelasan setiap soal setelah tryout selesai." },
  { title: "Peringkat peserta", body: "Bandingkan skor terbaikmu dengan peserta lain pada paket yang sama." },
];

const STEPS = [
  { title: "Masuk dengan Google", body: "Satu klik, tanpa formulir pendaftaran." },
  { title: "Kerjakan tryout", body: "110 soal dalam 100 menit. Jawaban tersimpan otomatis walau koneksi putus sebentar." },
  { title: "Pelajari hasilnya", body: "Cek skor per subtes, pembahasan, dan posisimu di peringkat." },
];

const FAQ = [
  {
    q: "Apakah AyoASN gratis?",
    a: "Ya, paket bertanda Gratis bisa dikerjakan siapa saja setelah masuk. Paket Premium terbuka otomatis setelah pembayaran diterima.",
  },
  {
    q: "Apa bedanya dengan ujian SKD resmi?",
    a: "Format, jumlah soal, durasi, dan cara penilaiannya mengikuti SKD. Namun AyoASN adalah platform latihan mandiri, tidak berafiliasi dengan BKN, dan tidak menjamin kelulusan.",
  },
  {
    q: "Bagaimana jika koneksi internet terputus?",
    a: "Jawaban disimpan ke server setiap kali kamu memilih opsi, dan yang tertunda dikirim ulang saat koneksi pulih. Waktu tetap berjalan sesuai jam server.",
  },
  {
    q: "Berapa ambang batas kelulusannya?",
    a: "Mengikuti pengaturan setiap paket. Untuk CPNS umumnya TWK 65, TIU 80, dan TKP 166; kamu harus memenuhi ketiganya.",
  },
  {
    q: "Bolehkah mengerjakan satu paket berkali-kali?",
    a: "Boleh. Setiap percobaan tercatat di riwayat dashboard, dan peringkat memakai skor terbaikmu.",
  },
];

export const metadata: Metadata = { alternates: { canonical: "/" } };

const STRUCTURED_DATA = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${SITE_URL}/#org`,
      name: "AyoASN",
      url: `${SITE_URL}/`,
      logo: `${SITE_URL}/brand/logo.png`,
    },
    {
      "@type": "WebSite",
      name: "AyoASN",
      url: `${SITE_URL}/`,
      inLanguage: "id-ID",
      publisher: { "@id": `${SITE_URL}/#org` },
    },
    {
      "@type": "FAQPage",
      mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
    },
  ],
};

export default function HomePage() {
  return (
    <>
      <SiteHeader />
      <JsonLd data={STRUCTURED_DATA} />
      <main className="flex-1">
        <section className="relative overflow-hidden bg-linear-to-br from-brand-950 via-brand-700 to-brand-400 text-white">
          <IndonesiaDotMap />
          <div
            aria-hidden
            className="pointer-events-none absolute -right-24 top-1/2 size-[36rem] -translate-y-1/2 rounded-full bg-brand-300/30 blur-3xl"
          />
          <div className="relative mx-auto grid max-w-6xl items-end gap-8 px-4 pt-16 sm:pt-24 lg:grid-cols-[1.15fr_1fr]">
            <div className="pb-4 lg:pb-24">
              <div className="mb-4 flex flex-wrap items-center gap-2.5">
                <span className="inline-flex items-center rounded-full bg-accent-400 px-3 py-1 text-xs font-bold text-brand-900">
                  Simulasi CAT SKD
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/45 bg-linear-to-r from-amber-400/20 via-yellow-300/15 to-amber-400/20 px-3.5 py-1 text-xs font-semibold tracking-wide text-amber-100 shadow-sm shadow-black/20 backdrop-blur-sm">
                  <svg aria-hidden viewBox="0 0 20 20" fill="currentColor" className="size-3.5 shrink-0 text-amber-300">
                    <path
                      fillRule="evenodd"
                      d="M10 1a.75.75 0 0 1 .56.25l1.95 2.18 2.86-.58a.75.75 0 0 1 .88.88l-.58 2.86 2.18 1.95a.75.75 0 0 1 0 1.12l-2.18 1.95.58 2.86a.75.75 0 0 1-.88.88l-2.86-.58-1.95 2.18a.75.75 0 0 1-1.12 0L7.49 16.77l-2.86.58a.75.75 0 0 1-.88-.88l.58-2.86L2.15 11.66a.75.75 0 0 1 0-1.12l2.18-1.95-.58-2.86a.75.75 0 0 1 .88-.88l2.86.58L9.44 1.25A.75.75 0 0 1 10 1Zm3.22 7.28a.75.75 0 1 0-1.06-1.06L9.25 10.13 7.84 8.72a.75.75 0 0 0-1.06 1.06l1.94 1.94a.75.75 0 0 0 1.06 0l3.44-3.44Z"
                      clipRule="evenodd"
                    />
                  </svg>
                  <span>Soal Sesuai Kisi-kisi KemenPANRB No. 674 2026</span>
                </span>
              </div>
              <h1 className="max-w-2xl text-3xl leading-tight font-extrabold sm:text-5xl">
                Latihan SKD seperti hari ujian, kapan saja dari HP-mu.
              </h1>
              <p className="mt-4 max-w-xl text-brand-100">
                110 soal TWK, TIU, dan TKP dalam 100 menit, dinilai otomatis dengan ambang batas resmi, lengkap
                dengan pembahasan dan peringkat.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link
                  href="/dashboard"
                  className="rounded-xl bg-accent-400 px-5 py-3 font-bold text-brand-900 shadow hover:bg-accent-300"
                >
                  Mulai Tryout Gratis
                </Link>
                <a href="#paket" className="rounded-xl border border-white/40 px-5 py-3 font-semibold hover:bg-white/10">
                  Lihat paket
                </a>
              </div>
            </div>
            <Parallax speed={0.2} className="mx-auto w-80 sm:w-[26rem] lg:w-full lg:max-w-[520px]">
              <HeroSlideshow sizes="(min-width: 1024px) 520px, (min-width: 640px) 416px, 320px" />
            </Parallax>
          </div>
        </section>

        <GameAdStrip />

        <Suspense fallback={null}>
          <TryoutAkbarBar />
        </Suspense>

        <FreeEbookSection />

        <Suspense fallback={null}>
          <FlashSaleBar />
        </Suspense>

        <section className="mx-auto max-w-6xl px-4 py-14">
          <h2 className="text-2xl font-bold">Kenapa AyoASN?</h2>
          <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map((f) => (
              <li key={f.title} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <h3 className="font-semibold">{f.title}</h3>
                <p className="mt-2 text-sm text-slate-600">{f.body}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="bg-white">
          <div className="mx-auto max-w-6xl px-4 py-14">
            <h2 className="text-2xl font-bold">Cara kerja</h2>
            <ol className="mt-6 grid gap-4 sm:grid-cols-3">
              {STEPS.map((s, i) => (
                <li key={s.title} className="flex gap-4">
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-600 font-bold text-white">
                    {i + 1}
                  </span>
                  <div>
                    <h3 className="font-semibold">{s.title}</h3>
                    <p className="mt-1 text-sm text-slate-600">{s.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="paket" className="mx-auto max-w-6xl scroll-mt-16 px-4 py-14">
          <h2 className="text-2xl font-bold">Pilih paket</h2>
          <Suspense fallback={<div className="mt-6 h-72 animate-pulse rounded-2xl bg-white" />}>
            <Plans />
          </Suspense>
          <h3 className="mt-12 text-lg font-bold">Daftar tryout</h3>
          <Suspense fallback={<div className="mt-6 h-32 animate-pulse rounded-2xl bg-white" />}>
            <Packages />
          </Suspense>
          <h3 id="latihan" className="mt-12 scroll-mt-16 text-lg font-bold">Latihan Materi</h3>
          <p className="mt-1 text-sm text-slate-600">Latihan per materi tanpa timer, lengkap dengan pembahasan. Masuk dulu untuk mengerjakan.</p>
          <Suspense fallback={<div className="mt-6 h-32 animate-pulse rounded-2xl bg-white" />}>
            <PracticePackages />
          </Suspense>

          <div
            id="time-rush"
            className="relative mt-14 scroll-mt-16 overflow-hidden rounded-3xl bg-linear-to-br from-brand-950 via-brand-800 to-brand-700 p-6 text-white shadow-xl ring-2 ring-accent-400 sm:p-8"
          >
            <div
              aria-hidden
              className="pointer-events-none absolute -right-16 -top-16 size-64 rounded-full bg-accent-400/20 blur-3xl"
            />
            <div className="relative">
              <div className="flex flex-wrap items-center gap-2.5">
                <h3 className="text-xl font-extrabold text-white sm:text-2xl">Latihan Time Rush</h3>
                <span className="rounded-full bg-accent-400 px-3 py-0.5 text-xs font-extrabold text-brand-950 shadow-xs">
                  Berpacu dengan Waktu
                </span>
              </div>
              <p className="mt-2 max-w-3xl text-sm leading-relaxed text-brand-100">
                Simulasi 3 tes terpisah dengan batas{" "}
                <strong className="font-bold text-accent-300">
                  {TIME_RUSH_SECONDS.toLocaleString("id-ID")} detik per soal
                </strong>{" "}
                (otomatis pindah soal saat timer habis). Melatih kesiapan mental dan ketepatan nilai sempurna di bawah
                tekanan waktu.
              </p>
              <ul className="mt-6 grid gap-4 sm:grid-cols-3">
                {TIME_RUSH_TESTS.map((t) => (
                  <li
                    key={t.subtest}
                    className="flex flex-col rounded-2xl border border-white/15 bg-white p-5 text-slate-900 shadow-lg"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-full bg-brand-700 px-2.5 py-0.5 text-xs font-bold text-white">
                        {t.subtest}
                      </span>
                      <span className="text-xs font-semibold text-slate-500">
                        {t.questionCount} soal · {TIME_RUSH_SECONDS.toLocaleString("id-ID")} dtk/soal
                      </span>
                    </div>
                    <h4 className="mt-2.5 font-bold text-slate-900">{t.title}</h4>
                    <p className="mt-1 flex-1 text-sm text-slate-600">{t.description}</p>
                    <Link
                      href={`/time-rush/${t.slug}`}
                      className="mt-4 block rounded-xl bg-accent-400 py-2.5 text-center text-sm font-extrabold text-brand-950 shadow-xs transition hover:bg-accent-300"
                    >
                      Mulai {t.subtest}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <GameBanner />
        </section>

        <section className="bg-brand-50/60">
          <div className="mx-auto max-w-6xl px-4 py-14">
            <h2 className="text-2xl font-bold">Pertanyaan umum</h2>
            <div className="mt-6 grid items-start gap-4 md:grid-cols-2">
              {[FAQ.slice(0, Math.ceil(FAQ.length / 2)), FAQ.slice(Math.ceil(FAQ.length / 2))].map((col, i) => (
                <div key={i} className="space-y-4">
                  {col.map((f) => (
                    <details
                      key={f.q}
                      className="group rounded-2xl border border-slate-200 bg-white transition-shadow open:border-brand-200 open:shadow-md open:shadow-brand-100"
                    >
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-5 font-semibold text-slate-800 [&::-webkit-details-marker]:hidden">
                        {f.q}
                        <span
                          aria-hidden
                          className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-50 text-lg leading-none text-brand-600 transition group-open:rotate-45 group-open:bg-brand-600 group-open:text-white"
                        >
                          +
                        </span>
                      </summary>
                      <p className="-mt-1 px-5 pb-5 text-sm leading-relaxed text-slate-600">{f.a}</p>
                    </details>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
      <Suspense>
        <RecentActivity />
      </Suspense>
    </>
  );
}

/** Pop up aktivitas sungguhan (nama disingkat); tidak tampil bila belum ada data. */
async function RecentActivity() {
  const { data } = await (await createClient()).rpc("public_recent_activity");
  const activity = data as Activity | null;
  return activity && <ActivityToast activity={activity} />;
}

function Check({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex gap-2">
      <span aria-hidden className="font-bold text-emerald-500">✓</span>
      {children}
    </li>
  );
}

async function Plans() {
  const supabase = await createClient();
  const [bundles, flashSettings] = await Promise.all([listActiveBundles(supabase), getFlashSaleSettings()]);
  const flash = resolveActiveFlashSale(flashSettings);
  const cols = bundles.length >= 2 ? "sm:grid-cols-2 lg:grid-cols-3" : "md:grid-cols-2";

  return (
    <div className={`mt-6 grid gap-4 ${cols}`}>
      <div className="flex flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h3 className="font-semibold">Paket TryOut Gratis</h3>
        <p className="mt-2 text-3xl font-extrabold">Rp0</p>
        <ul className="mt-4 flex-1 space-y-2 text-sm text-slate-700">
          <Check>Akses hanya 1 paket soal</Check>
          <Check>Simulasi CAT seperti asli</Check>
        </ul>
        <Link
          href="/dashboard"
          className="mt-6 rounded-lg border border-brand-600 py-2.5 text-center font-semibold text-brand-700 hover:bg-brand-50"
        >
          Mulai gratis
        </Link>
      </div>
      {bundles.map((b) => {
        const featured = b.id === BUNDLE_ID || b.grantsNewPackages;
        const finalPrice = flash ? applyFlashSale(b.price, flash.discountPercent) : b.price;
        return (
          <div
            key={b.id}
            className={
              featured
                ? "relative flex flex-col rounded-2xl bg-brand-700 p-6 text-white shadow-lg ring-2 ring-accent-400"
                : "flex flex-col rounded-2xl border border-brand-200 bg-white p-6 shadow-sm"
            }
          >
            {featured && (
              <span className="absolute -top-3 right-6 rounded-full bg-accent-400 px-3 py-0.5 text-xs font-bold text-brand-900">
                Paling lengkap
              </span>
            )}
            <h3 className="font-semibold">{b.title}</h3>
            <div className="mt-2 flex flex-wrap items-baseline gap-2">
              <p className="text-3xl font-extrabold">{rupiah(finalPrice)}</p>
              {flash && finalPrice < b.price && (
                <>
                  <span className={`text-sm line-through ${featured ? "text-brand-200" : "text-slate-400"}`}>
                    {rupiah(b.price)}
                  </span>
                  <span className="rounded-full bg-accent-400 px-2 py-0.5 text-[11px] font-extrabold text-brand-950">
                    -{flash.discountPercent}%
                  </span>
                </>
              )}
              {!flash && b.earlyBirdActive && b.regularPrice > finalPrice && (
                <>
                  <span className={`text-sm line-through ${featured ? "text-brand-200" : "text-slate-400"}`}>
                    {rupiah(b.regularPrice)}
                  </span>
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-extrabold text-amber-900">
                    Early Bird
                  </span>
                </>
              )}
            </div>
            {b.description && (
              <p className={`mt-2 text-sm ${featured ? "text-brand-100" : "text-slate-600"}`}>{b.description}</p>
            )}
            <ul className={`mt-4 flex-1 space-y-2 text-sm ${featured ? "text-brand-50" : "text-slate-700"}`}>
              {b.packageIds.size > 0 && <Check>Akses {b.packageIds.size} paket tryout</Check>}
              {b.events.map((e) => (
                <Check key={e.id}>Otomatis terdaftar di {e.title}</Check>
              ))}
              <Check>Simulasi CAT seperti asli</Check>
              <Check>Fitur peringkat</Check>
              <Check>Akses soal seumur hidup</Check>
            </ul>
            <form action={buyBundleById.bind(null, b.id)} className="mt-6">
              <button
                type="submit"
                className={
                  featured
                    ? "w-full rounded-lg bg-accent-400 py-2.5 font-bold text-brand-900 hover:bg-accent-300"
                    : "w-full rounded-lg bg-brand-600 py-2.5 font-bold text-white hover:bg-brand-700"
                }
              >
                Pilih paket
              </button>
            </form>
          </div>
        );
      })}
    </div>
  );
}

async function PracticePackages() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("packages")
    .select("id, title, description, is_premium, package_sections(subtest, question_count)")
    .eq("is_published", true)
    .eq("is_practice", true)
    .order("created_at", { ascending: true });
  const practice = (data ?? []) as {
    id: string;
    title: string;
    description: string | null;
    is_premium: boolean;
    package_sections: { subtest: string; question_count: number }[];
  }[];

  if (practice.length === 0) return <p className="mt-6 text-sm text-slate-500">Latihan segera hadir.</p>;

  return (
    <ul className="mt-6 grid gap-4 sm:grid-cols-3">
      {practice.map((p) => (
        <li key={p.id} className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <span className="self-start rounded-full bg-brand-50 px-2 py-0.5 text-xs font-bold text-brand-700">
            {p.package_sections.map((x) => x.subtest).join(" · ")}
          </span>
          <h4 className="mt-2 font-semibold">{p.title}</h4>
          {p.description && <p className="mt-1 flex-1 text-sm text-slate-600">{p.description}</p>}
          <p className="mt-3 text-xs text-slate-500">
            {p.package_sections.reduce((n, x) => n + x.question_count, 0)} soal · tanpa timer
            {p.is_premium ? " · Premium" : " · Gratis"}
          </p>
          <form action={startExam.bind(null, p.id, "/dashboard")} className="mt-auto pt-4">
            <button
              type="submit"
              className="w-full rounded-lg border border-brand-600 py-2 text-sm font-semibold text-brand-700 hover:bg-brand-50"
            >
              Mulai latihan
            </button>
          </form>
        </li>
      ))}
    </ul>
  );
}

const HOME_TRYOUTS = 9;

async function Packages() {
  const supabase = await createClient();
  const [{ data }, flashSettings] = await Promise.all([
    supabase
      .from("packages")
      .select("id, slug, title, description, is_premium, price, duration_minutes, package_sections(question_count)")
      .eq("is_published", true)
      .eq("is_practice", false)
      .eq("is_event", false)
      .order("created_at", { ascending: false }),
    getFlashSaleSettings(),
  ]);
  const flash = resolveActiveFlashSale(flashSettings);
  const sale = (n: number) => rupiah(applyFlashSale(n, flash?.discountPercent ?? 0));
  const packages = (data ?? []) as {
    id: string;
    slug: string;
    title: string;
    description: string | null;
    is_premium: boolean;
    price: number | null;
    duration_minutes: number;
    package_sections: { question_count: number }[];
  }[];

  if (packages.length === 0) return <p className="mt-6 text-sm text-slate-500">Paket segera hadir.</p>;

  return (
    <>
    <div className="mt-6">
    <AutoSlider label="Daftar tryout">
      {packages.slice(0, HOME_TRYOUTS).map((p) => (
        <li key={p.id} className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <h3 className="font-semibold">
              <Link href={`/tryout/${p.slug}`} className="hover:text-brand-600 hover:underline">
                {p.title}
              </Link>
            </h3>
            <span
              className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${
                p.is_premium ? "bg-accent-100 text-brand-900" : "bg-emerald-100 text-emerald-800"
              }`}
            >
              {p.is_premium ? (p.price ? `Premium · ${sale(p.price)}` : "Premium") : "Gratis"}
            </span>
          </div>
          {p.description && <p className="mt-2 flex-1 text-sm text-slate-600">{p.description}</p>}
          <p className="mt-3 text-xs text-slate-500">
            {p.package_sections.reduce((n, s) => n + s.question_count, 0)} soal · {p.duration_minutes} menit
          </p>
          <div className="mt-4 flex gap-3 text-sm">
            {p.is_premium && p.price ? (
              <form action={buyPackage.bind(null, p.id)} className="flex-1">
                <button type="submit" className="w-full rounded-lg bg-accent-400 py-2 font-semibold text-brand-900 hover:bg-accent-300">
                  Beli {sale(p.price)}
                </button>
              </form>
            ) : (
              <Link href={`/tryout/${p.slug}`} className="flex-1 rounded-lg bg-brand-600 py-2 text-center font-semibold text-white">
                Kerjakan
              </Link>
            )}
            <Link
              href={`/tryout/${p.slug}`}
              aria-label={`Detail ${p.title}`}
              className="self-center font-medium text-brand-600 hover:underline"
            >
              Detail
            </Link>
            <Link href={`/peringkat/${p.id}`} className="self-center font-medium text-brand-600 hover:underline">
              Peringkat
            </Link>
          </div>
        </li>
      ))}
    </AutoSlider>
    </div>
    {packages.length > HOME_TRYOUTS && (
      <Link href="/dashboard/katalog" className="mt-2 inline-block text-sm font-semibold text-brand-600 hover:underline">
        Lihat semua {packages.length} paket di Katalog Tryout →
      </Link>
    )}
    </>
  );
}

async function FlashSaleBar() {
  await io();
  const settings = await getFlashSaleSettings();
  const nowMs = new Date().getTime();
  const active = resolveActiveFlashSale(settings, nowMs);
  if (!active) return null;
  return (
    <FlashSaleBanner title={active.title} discountPercent={active.discountPercent} endsAt={active.endsAt} nowMs={nowMs} />
  );
}

async function TryoutAkbarBar() {
  const supabase = await createClient();
  const latestId = await getLatestToAkbarId(supabase);
  const [ev, access] = await Promise.all([
    getEventStatus(supabase, latestId).catch(() => null),
    getEventAccess(supabase, latestId).catch(() => null),
  ]);
  if (!ev || ev.phase === "ended") return null;

  const tanggal = new Date(ev.starts_at).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  });
  const pukul = `${formatEventTime(ev.starts_at)} - ${formatEventTime(ev.ends_at)} WIB`;
  const kuota = `${ev.registered.toLocaleString("id-ID")}/${ev.quota.toLocaleString("id-ID")}`;

  return (
    <section aria-label="Tryout Akbar" className="border-b border-accent-200 bg-accent-50">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-extrabold text-brand-900">{ev.title} Akan Segera Dimulai</h2>
          <dl className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-700">
            <div>
              <dt className="inline font-medium text-slate-500">Tanggal: </dt>
              <dd className="inline font-semibold text-slate-900">{tanggal}</dd>
            </div>
            <div>
              <dt className="inline font-medium text-slate-500">Pukul: </dt>
              <dd className="inline font-semibold text-slate-900">{pukul}</dd>
            </div>
            <div>
              <dt className="inline font-medium text-slate-500">{access?.bundleOnly ? "Syarat ikut: " : "Kuota peserta: "}</dt>
              <dd className="inline font-semibold tabular-nums text-slate-900">
                {access?.bundleOnly ? `beli ${access.forSale.map((b) => b.title).join(" atau ") || "paket"}` : kuota}
              </dd>
            </div>
          </dl>
        </div>
        <Link
          href="/toakbar"
          className="inline-flex shrink-0 items-center justify-center rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-brand-700"
        >
          Ikut Tryout Akbar
        </Link>
      </div>
    </section>
  );
}
