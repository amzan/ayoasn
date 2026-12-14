import type { MetadataRoute } from "next";

// Web App Manifest: membuat ayoasn.com bisa dipasang sebagai aplikasi (PWA). Ikon (juga favicon): scripts/pwa-icons.mjs.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "AyoASN — Tryout SKD CPNS & Kedinasan",
    short_name: "AyoASN",
    description: "Tryout CAT SKD CPNS & Sekolah Kedinasan: TWK, TIU, TKP dengan pembahasan dan peringkat.",
    lang: "id",
    start_url: "/dashboard?source=pwa",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#ffffff",
    theme_color: "#1f4fa6",
    categories: ["education"],
    icons: [
      { src: "/pwa/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/pwa/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/pwa/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
