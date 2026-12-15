import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/env";
import { listArticles } from "@/lib/public-articles";
import { listPublishedPackageSlugs } from "@/lib/public-packages";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [packages, articles] = await Promise.all([listPublishedPackageSlugs(), listArticles()]);
  return [
    { url: `${SITE_URL}/`, changeFrequency: "weekly", priority: 1 },
    { url: `${SITE_URL}/toakbar`, changeFrequency: "daily", priority: 0.9 },
    { url: `${SITE_URL}/kisi-kisi`, changeFrequency: "monthly", priority: 0.8 },
    { url: `${SITE_URL}/formasi`, changeFrequency: "daily", priority: 0.8 },
    { url: `${SITE_URL}/artikel`, changeFrequency: "weekly", priority: 0.7 },
    ...articles.map((a) => ({ url: `${SITE_URL}/artikel/${a.slug}`, lastModified: a.updated_at, priority: 0.6 })),
    ...packages.map((p) => ({
      url: `${SITE_URL}/tryout/${p.slug}`,
      lastModified: p.updated_at,
      changeFrequency: "weekly" as const,
      priority: 0.7,
    })),
  ];
}
