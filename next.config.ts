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
