import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Server mandiri (.next/standalone/server.js) untuk hosting Node.js seperti cPanel.
  output: "standalone",
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // Import soal mengunggah file .xlsx (berisi gambar) hingga 20 MB lewat Server Action (default 1 MB).
    serverActions: { bodySizeLimit: "21mb" },
  },
  // File verifikasi Google Search Console (/googleXXXX.html), nama file diatur admin di /admin/seo.
  async rewrites() {
    return [{ source: "/:file(google[a-z0-9]+\\.html)", destination: "/api/google-verification/:file" }];
  },
  // Service worker PWA: selalu ambil versi terbaru agar pembaruan langsung terpasang.
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        ],
      },
    ];
  },
  images: {
    remotePatterns: [
      // Foto profil Google
      { protocol: "https", hostname: "lh3.googleusercontent.com" },
      // Gambar soal di Supabase Storage (bucket publik)
      { protocol: "https", hostname: "*.supabase.co", pathname: "/storage/v1/object/public/**" },
    ],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
