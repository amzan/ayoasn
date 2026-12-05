import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/env";
import { listPublishedPackageSlugs } from "@/lib/public-packages";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const packages = await listPublishedPackageSlugs();
  return [
    { url: `${SITE_URL}/`, changeFrequency: "weekly", priority: 1 },
    { url: `${SITE_URL}/kisi-kisi`, changeFrequency: "monthly", priority: 0.8 },
    { url: `${SITE_URL}/formasi`, changeFrequency: "daily", priority: 0.8 },
    ...packages.map((p) => ({
      url: `${SITE_URL}/tryout/${p.slug}`,
      lastModified: p.updated_at,
      changeFrequency: "weekly" as const,
      priority: 0.7,
    })),
  ];
}
