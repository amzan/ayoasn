// Metadata SEO bersama. Objek openGraph di halaman menggantikan milik layout seluruhnya,
// jadi field dasarnya diulang di sini.
import type { Metadata } from "next";

export const SITE_NAME = "AyoASN";

export function pageMeta(path: string, title: string, description: string): Metadata {
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      locale: "id_ID",
      url: path,
      title: `${title} | ${SITE_NAME}`,
      description,
      images: [{ url: "/opengraph-image.jpg", width: 1200, height: 630, alt: "AyoASN: latihan SKD seperti hari ujian" }],
    },
  };
}
