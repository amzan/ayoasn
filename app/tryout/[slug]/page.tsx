import type { Metadata } from "next";
import Link from "next/link";
import { ShareButton } from "@/components/ShareButton";
import { io } from "next/cache";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { breadcrumb, JsonLd } from "@/components/JsonLd";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { DIFFICULTY_LABEL } from "@/lib/admin/package-input";
import { getSessionUser } from "@/lib/auth";
import { SITE_URL } from "@/lib/env";
import { messageForCode } from "@/lib/errors";
import { applyFlashSale, getFlashSaleSettings, resolveActiveFlashSale } from "@/lib/flash-sale";
import { getBundle, rupiah } from "@/lib/payments";
import { getPublishedPackage, packageSummary, type PublicPackage, totalQuestions } from "@/lib/public-packages";
import { pageMeta } from "@/lib/seo";
import { createClient } from "@/lib/supabase/server";
import { buyBundle, buyPackage } from "../../bayar/actions";
import { startExam } from "../../ujian/actions";

const SUBTEST_NAME = { TWK: "Tes Wawasan Kebangsaan", TIU: "Tes Intelegensi Umum", TKP: "Tes Karakteristik Pribadi" };

export async function generateMetadata({ params }: PageProps<"/tryout/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const p = await getPublishedPackage(slug);
  if (!p) notFound(); // status 404 untuk mesin pencari
  const label = p.is_premium ? "Premium" : "Gratis"; // tanpa harga: judul ikut tampil di pratinjau tautan, harga bisa berubah
  const title = p.title.toLowerCase().includes(label.toLowerCase()) ? p.title : `${p.title} (${label})`;
  return pageMeta(`/tryout/${p.slug}`, title, p.description || packageSummary(p));
}

export default function TryoutPage({ params, searchParams }: PageProps<"/tryout/[slug]">) {
  return (
    <>
      <SiteHeader />
      <main className="flex-1">
        <Suspense fallback={<div className="mx-auto mt-8 h-96 max-w-4xl animate-pulse rounded-2xl bg-white" />}>
          <Detail params={params} searchParams={searchParams} />
        </Suspense>
      </main>
      <SiteFooter />
    </>
  );
}

async function Detail({
  params,
  searchParams,
}: {
  params: PageProps<"/tryout/[slug]">["params"];
  searchParams: PageProps<"/tryout/[slug]">["searchParams"];
}) {
  const { slug } = await params;
  const p = await getPublishedPackage(slug);
  if (!p) notFound();
  const url = `${SITE_URL}/tryout/${p.slug}`;

  return (
    <>
      <JsonLd
        data={breadcrumb([
          { name: "Beranda", url: `${SITE_URL}/` },
          { name: "Paket tryout", url: `${SITE_URL}/#paket` },
          { name: p.title, url },
        ])}
      />
      <Suspense fallback={null}>
        <ProductJsonLd pkg={p} url={url} />
      </Suspense>

      <section className="bg-linear-to-br from-brand-950 via-brand-700 to-brand-400 text-white">
        <div className="mx-auto max-w-4xl px-4 py-10 sm:py-14">
          <nav aria-label="Breadcrumb" className="text-sm text-brand-100">
            <Link href="/" className="hover:underline">
              Beranda
            </Link>{" "}
            /{" "}
            <Link href="/#paket" className="hover:underline">
              Paket tryout
            </Link>
          </nav>
          <p className="mt-4 flex flex-wrap gap-2 text-xs font-bold">
            <span className={`rounded-full px-3 py-1 ${p.is_premium ? "bg-accent-400 text-brand-900" : "bg-emerald-400 text-emerald-950"}`}>
              {p.is_premium ? "Premium" : "Gratis"}
            </span>
            {p.category && <span className="rounded-full bg-white/15 px-3 py-1">{p.category.name}</span>}
          </p>
          <h1 className="mt-3 text-3xl leading-tight font-extrabold sm:text-4xl">{p.title}</h1>
          <p className="mt-3 max-w-2xl text-brand-100">{p.description || packageSummary(p)}</p>
          <ShareButton
            path={`/tryout/${p.slug}`}
            title={p.title}
            label="Bagikan tryout ini"
            className="mt-4 rounded-lg bg-white/15 px-3 py-1.5 text-sm font-semibold hover:bg-white/25"
          />
        </div>
      </section>

      <div className="mx-auto grid max-w-4xl gap-6 px-4 py-10 md:grid-cols-[1fr_18rem]">
        <div className="space-y-6">
          <dl className="grid grid-cols-3 gap-3">
            {[
              { k: "Jumlah soal", v: totalQuestions(p) },
              { k: "Durasi", v: `${p.duration_minutes} menit` },
              { k: "Tingkat", v: DIFFICULTY_LABEL[p.difficulty] },
            ].map((s) => (
              <div key={s.k} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <dt className="text-xs text-slate-500">{s.k}</dt>
                <dd className="mt-1 text-lg font-bold">{s.v}</dd>
              </div>
            ))}
          </dl>

          <section>
            <h2 className="text-lg font-bold">Komposisi soal & ambang batas</h2>
            <div className="mt-3 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs text-slate-500">
                  <tr>
                    <th className="px-4 py-2 font-semibold">Subtes</th>
                    <th className="px-4 py-2 text-right font-semibold">Soal</th>
                    <th className="px-4 py-2 text-right font-semibold">Ambang batas</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {p.package_sections.map((s) => (
                    <tr key={s.subtest}>
                      <td className="px-4 py-3">
                        <span className="font-semibold">{s.subtest}</span>{" "}
                        <span className="text-slate-500">{SUBTEST_NAME[s.subtest]}</span>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">{s.question_count}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{s.passing_grade}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section>
            <h2 className="text-lg font-bold">Yang kamu dapat</h2>
            <ul className="mt-3 space-y-2 text-sm text-slate-700">
              <li>✓ Simulasi CAT seperti ujian SKD BKN: timer, panel nomor soal, dan tanda ragu-ragu.</li>
              <li>✓ Nilai TWK, TIU, dan TKP dihitung otomatis dengan ambang batas per subtes.</li>
              <li>✓ Pembahasan setiap soal setelah tryout selesai.</li>
              <li>
                ✓{" "}
                <Link href={`/peringkat/${p.id}`} className="text-brand-600 hover:underline">
                  Peringkat
                </Link>{" "}
                untuk membandingkan skormu dengan peserta lain.
              </li>
            </ul>
            <p className="mt-4 text-sm text-slate-500">
              Belum tahu materinya? Baca{" "}
              <Link href="/kisi-kisi" className="text-brand-600 hover:underline">
                kisi-kisi SKD CPNS 2026
              </Link>
              .
            </p>
          </section>
        </div>

        <aside className="md:sticky md:top-20 md:self-start">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">Harga</p>
            {p.is_premium && p.price ? (
              <Suspense fallback={<div className="h-8 w-28 animate-pulse rounded-lg bg-slate-100" />}>
                <SalePrice price={p.price} />
              </Suspense>
            ) : (
              <p className="text-2xl font-extrabold">{p.is_premium ? "Premium" : "Gratis"}</p>
            )}
            <Suspense fallback={<div className="mt-4 h-10 animate-pulse rounded-lg bg-slate-100" />}>
              <Actions pkg={p} searchParams={searchParams} />
            </Suspense>
          </div>
        </aside>
      </div>
    </>
  );
}

/** Flash Sale yang berjalan saat permintaan ini. io(): bergantung jam, jadi tidak ikut di-prerender. */
async function currentFlashSale() {
  await io();
  return resolveActiveFlashSale(await getFlashSaleSettings());
}

/** Harga yang akan ditagih; saat Flash Sale, harga normal dicoret. */
async function SalePrice({ price }: { price: number }) {
  const flash = await currentFlashSale();
  const finalPrice = flash ? applyFlashSale(price, flash.discountPercent) : price;
  return (
    <div className="flex flex-wrap items-baseline gap-x-2">
      <p className="text-2xl font-extrabold">{rupiah(finalPrice)}</p>
      {flash && finalPrice < price && (
        <>
          <s className="text-sm text-slate-400">{rupiah(price)}</s>
          <span className="rounded-full bg-accent-400 px-2 py-0.5 text-[11px] font-extrabold text-brand-950">
            -{flash.discountPercent}%
          </span>
        </>
      )}
    </div>
  );
}

/** Data produk untuk mesin pencari, dengan harga yang sama seperti di halaman. */
async function ProductJsonLd({ pkg: p, url }: { pkg: PublicPackage; url: string }) {
  const flash = await currentFlashSale();
  const base = p.is_premium ? (p.price ?? null) : 0;
  const price = base && flash ? applyFlashSale(base, flash.discountPercent) : base;
  return (
    <JsonLd
      data={{
        "@context": "https://schema.org",
        "@type": "Product",
        name: p.title,
        description: p.description || packageSummary(p),
        url,
        image: `${SITE_URL}/opengraph-image.jpg`,
        brand: { "@type": "Brand", name: "AyoASN" },
        category: "Tryout SKD CPNS",
        ...(price !== null && {
          offers: {
            "@type": "Offer",
            price,
            priceCurrency: "IDR",
            availability: "https://schema.org/InStock",
            url,
          },
        }),
      }}
    />
  );
}

/** Tombol sesuai status peserta: mulai (gratis/sudah punya) atau beli. */
async function Actions({ pkg, searchParams }: { pkg: PublicPackage; searchParams: PageProps<"/tryout/[slug]">["searchParams"] }) {
  const [{ error }, user, supabase] = await Promise.all([searchParams, getSessionUser(), createClient()]);
  const [owned, bundle, flash] = await Promise.all([
    user && pkg.is_premium && user.role !== "admin"
      ? supabase
          .from("package_access")
          .select("package_id")
          .eq("user_id", user.id)
          .eq("package_id", pkg.id)
          .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
          .maybeSingle()
          .then((r) => Boolean(r.data))
      : Promise.resolve(false),
    getBundle(supabase),
    currentFlashSale(),
  ]);
  const sale = (n: number) => rupiah(flash ? applyFlashSale(n, flash.discountPercent) : n);
  const canStart = !pkg.is_premium || user?.role === "admin" || owned;
  const inBundle = bundle?.packageIds.has(pkg.id) ?? false;
  const back = `/tryout/${pkg.slug}`;

  return (
    <div className="mt-4 space-y-2">
      {typeof error === "string" && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {messageForCode(error)}
        </p>
      )}
      {canStart ? (
        <form action={startExam.bind(null, pkg.id, back)}>
          <button type="submit" className="w-full rounded-lg bg-brand-600 py-2.5 font-semibold text-white hover:bg-brand-700">
            {user ? "Mulai tryout" : "Masuk & mulai tryout"}
          </button>
        </form>
      ) : (
        <>
          {pkg.price ? (
            <form action={buyPackage.bind(null, pkg.id)}>
              <button type="submit" className="w-full rounded-lg bg-accent-400 py-2.5 font-bold text-brand-900 hover:bg-accent-300">
                Beli {sale(pkg.price)}
              </button>
            </form>
          ) : null}
          {inBundle && bundle ? (
            <form action={buyBundle}>
              <button
                type="submit"
                className={`w-full rounded-lg py-2.5 text-sm font-semibold ${
                  pkg.price ? "border border-brand-600 text-brand-700 hover:bg-brand-50" : "bg-accent-400 text-brand-900 hover:bg-accent-300"
                }`}
              >
                {pkg.price ? "Atau" : "Buka dengan"} {bundle.title} {sale(bundle.price)}
              </button>
            </form>
          ) : null}
          {!pkg.price && !inBundle && <p className="rounded-lg bg-slate-100 py-2 text-center text-sm text-slate-500">Hubungi admin untuk akses</p>}
        </>
      )}
    </div>
  );
}
