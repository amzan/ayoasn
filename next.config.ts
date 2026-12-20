import type { NextConfig } from "next";

// Halaman diprerender sebagian (PPR), jadi nonce tidak bisa dipakai dan script inline Next butuh
// 'unsafe-inline'. Tag baru di GTM yang memuat domain lain harus ditambahkan di sini.
const isDev = process.env.NODE_ENV === "development";
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const googleAds =
  "https://www.google.com https://www.googleadservices.com https://*.doubleclick.net https://pagead2.googlesyndication.com";
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""} https://*.googletagmanager.com https://*.google-analytics.com https://challenges.cloudflare.com ${googleAds}`,
  "style-src 'self' 'unsafe-inline' https://*.googletagmanager.com https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  // Gambar soal, artikel, dan pop up boleh berupa tautan luar dari admin.
  "img-src 'self' data: blob: https:",
  `connect-src 'self' ${supabaseUrl} https://*.googletagmanager.com https://*.google-analytics.com https://*.analytics.google.com ${googleAds}`,
  "frame-src https://challenges.cloudflare.com https://*.googletagmanager.com https://*.doubleclick.net",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), usb=()" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Server mandiri (.next/standalone/server.js) untuk hosting Node.js seperti cPanel.
  output: "standalone",
  outputFileTracingIncludes: {
    "/api/ebook/catatan-skd-2027": ["./lib/assets/catatan-belajar-skd-2027.pdf"],
  },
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
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Service worker PWA: selalu ambil versi terbaru agar pembaruan langsung terpasang.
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
