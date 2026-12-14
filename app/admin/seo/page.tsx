import type { Metadata } from "next";
import { ActionForm, SubmitButton } from "@/components/admin/ActionForm";
import { Badge, Card, Field, inputClass, PageHeader } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/auth";
import { SITE_URL } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import type { SeoSettings } from "@/lib/seo-settings";
import { saveSeoSettings } from "../_actions/seo";

export const metadata: Metadata = { title: "SEO" };

const TOOLS = [
  { label: "Google Search Console", href: "https://search.google.com/search-console", note: "Verifikasi situs, kirim sitemap, pantau indeks & kata kunci." },
  { label: "Bing Webmaster Tools", href: "https://www.bing.com/webmasters", note: "Bisa impor langsung dari Search Console." },
  { label: "Google Analytics", href: "https://analytics.google.com/", note: "Buat properti GA4, salin Measurement ID (G-…)." },
  { label: "PageSpeed Insights", href: `https://pagespeed.web.dev/analysis?url=${encodeURIComponent(SITE_URL)}`, note: "Kecepatan & Core Web Vitals." },
  { label: "Rich Results Test", href: `https://search.google.com/test/rich-results?url=${encodeURIComponent(SITE_URL)}`, note: "Cek data terstruktur halaman." },
];

export default async function SeoAdminPage() {
  await requireAdmin();
  const supabase = await createClient();
  const { data } = await supabase.from("app_settings").select("*").maybeSingle();
  const s = (data ?? {}) as Partial<SeoSettings>;

  const status = [
    { k: "Google Search Console", on: !!(s.seo_google_verification || s.seo_google_html_file) },
    { k: "Bing Webmaster", on: !!(s.seo_bing_verification || s.seo_bing_xml_user) },
    { k: "Yandex Webmaster", on: !!s.seo_yandex_verification },
    { k: "Google Analytics 4", on: !!s.seo_ga_id },
    { k: "Google Tag Manager", on: !!s.seo_gtm_id },
  ];

  return (
    <>
      <PageHeader
        title="SEO & Webmaster"
        description="Kode verifikasi mesin pencari, analytics, dan judul/deskripsi default situs. Perubahan langsung terpasang di semua halaman publik."
      />

      <ul className="mb-6 flex flex-wrap gap-2">
        {status.map((x) => (
          <li key={x.k}>
            <Badge tone={x.on ? "green" : "slate"}>
              {x.on ? "✓" : "–"} {x.k}
            </Badge>
          </li>
        ))}
      </ul>

      <ActionForm action={saveSeoSettings} className="space-y-6">
        <Card>
          <h2 className="mb-1 font-semibold">Verifikasi webmaster</h2>
          <p className="mb-4 text-sm text-slate-500">
            Pilih metode verifikasi <strong>Tag HTML</strong> lalu tempel kode atau tag <code>&lt;meta&gt;</code> utuhnya di sini.
            Simpan dulu, baru klik &quot;Verifikasi&quot; di tool tersebut.
          </p>
          <div className="mb-4 grid gap-4 sm:grid-cols-2">
            <Field
              label="Google Search Console — file HTML (alternatif)"
              htmlFor="google_html_file"
              hint={
                s.seo_google_html_file ? (
                  <>
                    Aktif di{" "}
                    <a href={`/${s.seo_google_html_file}`} target="_blank" rel="noreferrer" className="text-brand-600 underline">
                      {SITE_URL}/{s.seo_google_html_file}
                    </a>
                  </>
                ) : (
                  "Pilih metode \"File HTML\" di Search Console, cukup tulis nama file yang diunduh (tidak perlu upload)."
                )
              }
            >
              <input
                id="google_html_file"
                name="google_html_file"
                placeholder="google1234567890abcdef.html"
                defaultValue={s.seo_google_html_file ?? ""}
                className={inputClass}
              />
            </Field>
            <Field
              label="Bing Webmaster — file XML (alternatif)"
              htmlFor="bing_xml_user"
              hint={
                s.seo_bing_xml_user ? (
                  <>
                    Aktif di{" "}
                    <a href="/BingSiteAuth.xml" target="_blank" rel="noreferrer" className="text-brand-600 underline">
                      {SITE_URL}/BingSiteAuth.xml
                    </a>
                  </>
                ) : (
                  "Pilih metode \"XML file\" di Bing, buka BingSiteAuth.xml yang diunduh, lalu tempel kode di dalam <user> (atau isi file utuh)."
                )
              }
            >
              <input
                id="bing_xml_user"
                name="bing_xml_user"
                placeholder="1A2B3C4D5E6F…"
                defaultValue={s.seo_bing_xml_user ?? ""}
                className={inputClass}
              />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Google Search Console" htmlFor="google" hint='name="google-site-verification"'>
              <input id="google" name="google" defaultValue={s.seo_google_verification ?? ""} className={inputClass} />
            </Field>
            <Field label="Bing Webmaster" htmlFor="bing" hint='name="msvalidate.01"'>
              <input id="bing" name="bing" defaultValue={s.seo_bing_verification ?? ""} className={inputClass} />
            </Field>
            <Field label="Yandex Webmaster" htmlFor="yandex" hint='name="yandex-verification"'>
              <input id="yandex" name="yandex" defaultValue={s.seo_yandex_verification ?? ""} className={inputClass} />
            </Field>
          </div>
        </Card>

        <Card>
          <h2 className="mb-4 font-semibold">Analytics</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Google Analytics 4 — Measurement ID" htmlFor="ga_id" hint="Kosongkan untuk mematikan.">
              <input id="ga_id" name="ga_id" placeholder="G-XXXXXXXXXX" defaultValue={s.seo_ga_id ?? ""} className={inputClass} />
            </Field>
            <Field
              label="Google Tag Manager — Container ID"
              htmlFor="gtm_id"
              hint="Opsional. Jika GA4 sudah dipasang lewat GTM, kosongkan kolom GA4 agar tidak terhitung dua kali."
            >
              <input id="gtm_id" name="gtm_id" placeholder="GTM-XXXXXXX" defaultValue={s.seo_gtm_id ?? ""} className={inputClass} />
            </Field>
          </div>
        </Card>

        <Card>
          <h2 className="mb-1 font-semibold">Judul & deskripsi default</h2>
          <p className="mb-4 text-sm text-slate-500">
            Tampil di hasil Google untuk beranda dan halaman tanpa judul sendiri. Kosongkan untuk memakai teks bawaan.
          </p>
          <div className="space-y-4">
            <Field label="Judul (maks. 120, ideal ±60 karakter)" htmlFor="title">
              <input
                id="title"
                name="title"
                maxLength={120}
                placeholder="Tryout SKD CPNS 2026 Gratis, Simulasi CAT BKN | AyoASN"
                defaultValue={s.seo_title ?? ""}
                className={inputClass}
              />
            </Field>
            <Field label="Meta description (maks. 300, ideal ±155 karakter)" htmlFor="description">
              <textarea
                id="description"
                name="description"
                rows={3}
                maxLength={300}
                defaultValue={s.seo_description ?? ""}
                className={inputClass}
              />
            </Field>
          </div>
        </Card>

        <SubmitButton>Simpan pengaturan SEO</SubmitButton>
      </ActionForm>

      <Card className="mt-6">
        <h2 className="mb-3 font-semibold">Sitemap & robots</h2>
        <p className="mb-3 text-sm text-slate-500">
          Dibuat otomatis (beranda, artikel, paket tryout). Setelah situs terverifikasi, kirim alamat sitemap di menu{" "}
          <em>Sitemaps</em> Search Console dan Bing.
        </p>
        <dl className="space-y-2 text-sm">
          {[`${SITE_URL}/sitemap.xml`, `${SITE_URL}/robots.txt`].map((u) => (
            <div key={u} className="flex flex-wrap gap-2">
              <dt className="sr-only">Alamat</dt>
              <dd>
                <a href={u} target="_blank" rel="noreferrer" className="font-mono text-brand-600 underline">
                  {u}
                </a>
              </dd>
            </div>
          ))}
        </dl>
      </Card>

      <Card className="mt-6">
        <h2 className="mb-3 font-semibold">Tools</h2>
        <ul className="grid gap-3 sm:grid-cols-2">
          {TOOLS.map((t) => (
            <li key={t.label}>
              <a
                href={t.href}
                target="_blank"
                rel="noreferrer"
                className="block rounded-xl border border-slate-200 p-3 hover:border-brand-300 hover:bg-brand-50"
              >
                <span className="font-medium text-slate-900">{t.label} ↗</span>
                <span className="block text-xs text-slate-500">{t.note}</span>
              </a>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
