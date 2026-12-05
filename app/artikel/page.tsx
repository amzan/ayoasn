import type { Metadata } from "next";
import Link from "next/link";
import { breadcrumb, JsonLd } from "@/components/JsonLd";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { SITE_URL } from "@/lib/env";
import { formatArticleDate, listArticles } from "@/lib/public-articles";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta(
  "/artikel",
  "Artikel & Tips SKD CPNS",
  "Tips belajar TWK, TIU, dan TKP, cara menghitung nilai SKD, dan info seleksi CPNS serta Sekolah Kedinasan terbaru.",
);

export default async function ArticlesPage() {
  const articles = await listArticles();
  return (
    <>
      <SiteHeader />
      <JsonLd
        data={breadcrumb([
          { name: "Beranda", url: `${SITE_URL}/` },
          { name: "Artikel", url: `${SITE_URL}/artikel` },
        ])}
      />
      <main className="flex-1">
        <section className="bg-linear-to-br from-brand-950 via-brand-700 to-brand-400 text-white">
          <div className="mx-auto max-w-6xl px-4 py-10 sm:py-14">
            <h1 className="text-3xl font-extrabold sm:text-4xl">Artikel & Tips SKD</h1>
            <p className="mt-3 max-w-2xl text-brand-100">
              Strategi belajar TWK, TIU, dan TKP, cara menghitung nilai, dan info seleksi CPNS terbaru.
            </p>
          </div>
        </section>
        <div className="mx-auto max-w-6xl px-4 py-10">
          {articles.length === 0 ? (
            <p className="text-sm text-slate-500">Artikel segera hadir.</p>
          ) : (
            <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {articles.map((a) => (
                <li key={a.id}>
                  <Link
                    href={`/artikel/${a.slug}`}
                    className="group flex h-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm hover:shadow-md"
                  >
                    {a.cover_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={a.cover_url} alt="" loading="lazy" className="aspect-video w-full object-cover" />
                    ) : (
                      <div aria-hidden className="aspect-video w-full bg-linear-to-br from-brand-700 to-brand-400" />
                    )}
                    <div className="flex flex-1 flex-col p-5">
                      <time dateTime={a.published_at} className="text-xs text-slate-500">
                        {formatArticleDate(a.published_at)}
                      </time>
                      <h2 className="mt-1 font-bold text-slate-900 group-hover:text-brand-600">{a.title}</h2>
                      {a.excerpt && <p className="mt-2 line-clamp-3 text-sm text-slate-600">{a.excerpt}</p>}
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
