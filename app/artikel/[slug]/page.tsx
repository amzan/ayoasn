import type { Metadata } from "next";
import Link from "next/link";
import { ShareButton } from "@/components/ShareButton";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { breadcrumb, JsonLd } from "@/components/JsonLd";
import { Markdown } from "@/components/Markdown";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { SITE_URL } from "@/lib/env";
import { articleDescription, formatArticleDate, getArticle, listArticles } from "@/lib/public-articles";
import { pageMeta } from "@/lib/seo";

export async function generateMetadata({ params }: PageProps<"/artikel/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const a = await getArticle(slug);
  if (!a) notFound();
  return pageMeta(`/artikel/${a.slug}`, a.title, articleDescription(a), {
    publishedTime: a.published_at,
    modifiedTime: a.updated_at,
    image: a.cover_url,
  });
}

export default function ArticlePage({ params }: PageProps<"/artikel/[slug]">) {
  return (
    <>
      <SiteHeader />
      <main className="flex-1">
        <Suspense fallback={<div className="mx-auto mt-8 h-96 max-w-3xl animate-pulse rounded-2xl bg-white" />}>
          <Article params={params} />
        </Suspense>
      </main>
      <SiteFooter />
    </>
  );
}

async function Article({ params }: { params: PageProps<"/artikel/[slug]">["params"] }) {
  const { slug } = await params;
  const [a, all] = await Promise.all([getArticle(slug), listArticles()]);
  if (!a) notFound();
  const url = `${SITE_URL}/artikel/${a.slug}`;
  const related = all.filter((x) => x.id !== a.id).slice(0, 3);

  return (
    <article className="mx-auto max-w-3xl px-4 py-10">
      <JsonLd
        data={breadcrumb([
          { name: "Beranda", url: `${SITE_URL}/` },
          { name: "Artikel", url: `${SITE_URL}/artikel` },
          { name: a.title, url },
        ])}
      />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "Article",
          headline: a.title,
          description: articleDescription(a),
          image: a.cover_url ? new URL(a.cover_url, SITE_URL).href : `${SITE_URL}/opengraph-image.jpg`,
          datePublished: a.published_at,
          dateModified: a.updated_at,
          inLanguage: "id-ID",
          mainEntityOfPage: url,
          author: { "@type": "Organization", name: "AyoASN", url: `${SITE_URL}/` },
          publisher: { "@type": "Organization", name: "AyoASN", logo: { "@type": "ImageObject", url: `${SITE_URL}/brand/logo.png` } },
        }}
      />

      <nav aria-label="Breadcrumb" className="text-sm text-slate-500">
        <Link href="/" className="hover:text-brand-600">
          Beranda
        </Link>{" "}
        /{" "}
        <Link href="/artikel" className="hover:text-brand-600">
          Artikel
        </Link>
      </nav>
      <h1 className="mt-3 text-3xl leading-tight font-extrabold text-slate-900 sm:text-4xl">{a.title}</h1>
      <p className="mt-3 text-sm text-slate-500">
        Tim AyoASN · <time dateTime={a.published_at}>{formatArticleDate(a.published_at)}</time> ·{" "}
        <ShareButton path={`/artikel/${a.slug}`} title={a.title} className="font-semibold text-brand-600 hover:underline" />
      </p>
      {a.cover_url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={a.cover_url} alt="" className="mt-6 aspect-video w-full rounded-2xl object-cover" />
      )}

      <div className="mt-8">
        <Markdown text={a.body} />
      </div>

      <aside className="mt-12 rounded-2xl bg-brand-700 p-6 text-white">
        <p className="text-lg font-bold">Uji kemampuanmu dengan simulasi CAT</p>
        <p className="mt-1 text-sm text-brand-100">110 soal TWK, TIU, TKP dalam 100 menit, dinilai otomatis lengkap dengan pembahasan.</p>
        <Link
          href="/#paket"
          className="mt-4 inline-block rounded-lg bg-accent-400 px-5 py-2.5 font-bold text-brand-900 hover:bg-accent-300"
        >
          Coba tryout gratis
        </Link>
      </aside>

      {related.length > 0 && (
        <section className="mt-12">
          <h2 className="text-lg font-bold">Artikel lainnya</h2>
          <ul className="mt-3 space-y-2">
            {related.map((r) => (
              <li key={r.id}>
                <Link href={`/artikel/${r.slug}`} className="font-medium text-brand-600 hover:underline">
                  {r.title}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}
