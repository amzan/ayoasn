import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { Plus_Jakarta_Sans } from "next/font/google";
import Script from "next/script";
import { BottomNav } from "@/components/BottomNav";
import { InstallPrompt } from "@/components/InstallPrompt";
import { PromoPopup } from "@/components/PromoPopup";
import { SITE_URL } from "@/lib/env";
import { getActivePopups } from "@/lib/popups";
import { getSeoSettings } from "@/lib/seo-settings";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
});

const DEFAULT_TITLE = "Tryout SKD CPNS 2026 Gratis, Simulasi CAT BKN | AyoASN";
const DEFAULT_DESCRIPTION =
  "Tryout SKD CPNS 2026 & Sekolah Kedinasan gratis dengan simulasi CAT seperti BKN: soal TWK, TIU, TKP, nilai otomatis, pembahasan, dan peringkat.";

const baseMetadata: Metadata = {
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

// Judul/deskripsi default & kode verifikasi webmaster diatur admin di /admin/seo.
export async function generateMetadata(): Promise<Metadata> {
  const seo = await getSeoSettings();
  const other: Record<string, string> = {};
  if (seo.seo_bing_verification) other["msvalidate.01"] = seo.seo_bing_verification;
  return {
    ...baseMetadata,
    title: { default: seo.seo_title ?? DEFAULT_TITLE, template: "%s | AyoASN" },
    description: seo.seo_description ?? DEFAULT_DESCRIPTION,
    openGraph: {
      ...baseMetadata.openGraph,
      ...(seo.seo_title && { title: seo.seo_title }),
      ...(seo.seo_description && { description: seo.seo_description }),
    },
    verification: {
      google: seo.seo_google_verification ?? undefined,
      yandex: seo.seo_yandex_verification ?? undefined,
      other,
    },
  };
}

/** Google Analytics 4 / Google Tag Manager bila ID-nya diisi admin. */
async function AnalyticsScripts() {
  const { seo_ga_id: ga, seo_gtm_id: gtm } = await getSeoSettings();
  return (
    <>
      {ga && (
        <>
          <Script src={`https://www.googletagmanager.com/gtag/js?id=${ga}`} strategy="afterInteractive" />
          <Script id="ga4" strategy="afterInteractive">
            {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${ga}');`}
          </Script>
        </>
      )}
      {gtm && (
        <Script id="gtm" strategy="afterInteractive">
          {`(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${gtm}');`}
        </Script>
      )}
    </>
  );
}

/** Iklan pop up yang diatur admin di /admin/popup. */
async function Promo() {
  return <PromoPopup popups={await getActivePopups()} />;
}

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
        <Suspense>
          <Promo />
        </Suspense>
        <Suspense>
          <AnalyticsScripts />
        </Suspense>
      </body>
    </html>
  );
}
