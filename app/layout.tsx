import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "AyoASN — Tryout CAT SKD CPNS & Sekolah Kedinasan",
    template: "%s | AyoASN",
  },
  description:
    "Latihan tryout simulasi CAT SKD (TWK, TIU, TKP) untuk CPNS dan Sekolah Kedinasan, lengkap dengan pembahasan dan peringkat.",
  // URL absolut untuk gambar preview link (app/opengraph-image.jpg, dibuat oleh scripts/og-image.mjs).
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://ayoasn.com"),
  openGraph: {
    type: "website",
    siteName: "AyoASN",
    locale: "id_ID",
    title: "AyoASN — Latihan SKD seperti hari ujian",
    description: "Tryout CAT SKD CPNS & Sekolah Kedinasan: TWK, TIU, TKP dengan pembahasan dan peringkat.",
  },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  themeColor: "#1f4fa6",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="id" className={`${jakarta.variable} h-full`}>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
