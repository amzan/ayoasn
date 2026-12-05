// Metadata SEO bersama. Objek openGraph di halaman menggantikan milik layout seluruhnya,
// jadi field dasarnya diulang di sini.
import type { Metadata } from "next";

export const SITE_NAME = "AyoASN";

export function pageMeta(
  path: string,
  title: string,
  description: string,
  article?: { publishedTime: string; modifiedTime: string; image?: string | null },
): Metadata {
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      ...(article
        ? { type: "article" as const, publishedTime: article.publishedTime, modifiedTime: article.modifiedTime }
        : { type: "website" as const }),
      siteName: SITE_NAME,
      locale: "id_ID",
      url: path,
      title: `${title} | ${SITE_NAME}`,
      description,
      images: article?.image
        ? [{ url: article.image, alt: title }]
        : [{ url: "/opengraph-image.jpg", width: 1200, height: 630, alt: "AyoASN: latihan SKD seperti hari ujian" }],
    },
  };
}
