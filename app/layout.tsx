import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { Plus_Jakarta_Sans } from "next/font/google";
import { BottomNav } from "@/components/BottomNav";
import { InstallPrompt } from "@/components/InstallPrompt";
import { SITE_URL } from "@/lib/env";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "Tryout SKD CPNS 2026 Gratis, Simulasi CAT BKN | AyoASN",
    template: "%s | AyoASN",
  },
  description:
    "Tryout SKD CPNS 2026 & Sekolah Kedinasan gratis dengan simulasi CAT seperti BKN: soal TWK, TIU, TKP, nilai otomatis, pembahasan, dan peringkat.",
  // URL absolut untuk gambar preview link (app/opengraph-image.jpg, dibuat oleh scripts/og-image.mjs).
  metadataBase: new URL(SITE_URL),
  openGraph: {
    type: "website",
    siteName: "AyoASN",
    locale: "id_ID",
    url: "/",
    title: "AyoASN — Latihan SKD seperti hari ujian",
    description: "Tryout CAT SKD CPNS & Sekolah Kedinasan: TWK, TIU, TKP dengan pembahasan dan peringkat.",
  },
  twitter: { card: "summary_large_image" },
  // PWA (manifest: app/manifest.ts). iOS memakai apple-touch-icon & mode layar penuh ini.
  applicationName: "AyoASN",
  appleWebApp: { capable: true, title: "AyoASN", statusBarStyle: "default" },
  icons: { apple: "/pwa/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  themeColor: "#1f4fa6",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="id" className={`${jakarta.variable} h-full`}>
      <body className="flex min-h-full flex-col">
        {children}
        <Suspense>
          <BottomNav />
          <InstallPrompt />
        </Suspense>
      </body>
    </html>
  );
}
