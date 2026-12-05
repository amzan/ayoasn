import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/env";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${SITE_URL}/`, changeFrequency: "weekly", priority: 1 },
    { url: `${SITE_URL}/kisi-kisi`, changeFrequency: "monthly", priority: 0.8 },
    { url: `${SITE_URL}/formasi`, changeFrequency: "daily", priority: 0.8 },
  ];
}
