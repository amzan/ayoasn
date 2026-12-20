import Link from "next/link";
import { Suspense } from "react";
import { getSessionUser } from "@/lib/auth";
import { EBOOK_DOWNLOAD_URL, EBOOK_FILENAME, hasEbookAccess } from "@/lib/ebook";

type AccessState = "guest" | "locked" | "unlocked";

const HIGHLIGHTS = [
  "Peta 10 submateri TIU & trik hitungan tanpa menghitung penuh",
  "Trik dua langkah TKP agar tembus skor aman di atas 166",
  "Strategi penalaran TWK & bedah studi kasus terbaru",
];

/** Bagian showcase Ebook Gratis dengan visual buku 3D; hanya bisa diunduh setelah login & minimal 1 transaksi. */
export function FreeEbookSection() {
  return (
    <section
      id="ebook-gratis"
      aria-labelledby="ebook-gratis-heading"
      className="relative overflow-hidden border-b border-brand-100 bg-linear-to-br from-brand-50 via-white to-accent-50/70"
    >
      <div
        aria-hidden
        className="pointer-events-none absolute -left-24 top-1/2 size-80 -translate-y-1/2 rounded-full bg-brand-200/35 blur-3xl"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -right-24 bottom-0 size-72 rounded-full bg-accent-200/35 blur-3xl"
      />

      <Suspense fallback={<EbookLayout access="guest" />}>
        <EbookAccessContent />
      </Suspense>
    </section>
  );
}

async function EbookAccessContent() {
  const user = await getSessionUser();
  let access: AccessState = "guest";
  if (user) {
    const unlocked = user.role === "admin" || (await hasEbookAccess(user.id));
    access = unlocked ? "unlocked" : "locked";
  }
  return <EbookLayout access={access} />;
}

function EbookLayout({ access }: { access: AccessState }) {
  const bookHref =
    access === "unlocked"
      ? EBOOK_DOWNLOAD_URL
      : access === "locked"
        ? "#paket"
        : `/login?next=${encodeURIComponent("/#ebook-gratis")}`;

  const bookLabel =
    access === "unlocked"
      ? "Download Ebook Gratis Catatan Belajar SKD 2027 (PDF)"
      : access === "locked"
        ? "Pilih paket tryout premium atau bundel untuk membuka Catatan Belajar SKD 2027"
        : "Masuk untuk mengunduh Catatan Belajar SKD 2027";

  const bookHint =
    access === "unlocked"
      ? "Klik buku untuk langsung mengunduh file PDF"
      : access === "locked"
        ? "Klik buku untuk memilih paket tryout premium / bundel"
        : "Masuk & selesaikan minimal 1 transaksi untuk mengunduh gratis";

  const bookFooterAction =
    access === "unlocked" ? "Unduh" : access === "locked" ? "Buka Akses" : "Masuk";

  return (
    <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 lg:grid-cols-[0.9fr_1.1fr] lg:gap-14 lg:py-16">
      {/* Visual Buku 3D Interaktif */}
      <div className="flex flex-col items-center justify-center">
        <EbookLink href={bookHref} download={access === "unlocked"} ariaLabel={bookLabel} className="group relative block cursor-pointer focus-visible:rounded-2xl">
          {/* Badge FREE melayang */}
          <span className="absolute -right-3 -top-3 z-20 inline-flex items-center gap-1 rounded-full bg-accent-400 px-3.5 py-1 text-xs font-extrabold tracking-wide text-brand-950 shadow-md ring-2 ring-white transition-transform duration-300 group-hover:scale-105">
            FREE
          </span>

          {/* Container 3D Perspective */}
          <div className="[perspective:1200px]">
            <div className="relative h-[320px] w-[228px] transition-transform duration-500 ease-out [transform-style:preserve-3d] [transform:rotateY(-22deg)_rotateX(4deg)] group-hover:[transform:rotateY(-8deg)_rotateX(2deg)_translateY(-6px)] motion-reduce:transition-none sm:h-[344px] sm:w-[244px]">
              {/* Sampul Depan */}
              <div className="absolute inset-0 flex flex-col justify-between overflow-hidden rounded-r-xl rounded-l-sm bg-linear-to-br from-brand-900 via-brand-700 to-brand-600 p-5 text-white shadow-[18px_20px_36px_-10px_rgba(16,36,81,0.45)] ring-1 ring-white/15 [backface-visibility:hidden] [transform:translateZ(18px)]">
                {/* Aksen garis kuning kiri seperti layout buku */}
                <div aria-hidden className="absolute inset-y-0 left-0 w-2 bg-accent-400" />
                {/* Kilau halus di sampul */}
                <div
                  aria-hidden
                  className="pointer-events-none absolute -right-12 -top-12 size-44 rounded-full bg-brand-300/20 blur-2xl transition-opacity duration-500 group-hover:opacity-90"
                />

                <div className="relative pl-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold tracking-[0.18em] text-accent-300 uppercase">
                      AyoASN
                    </span>
                    <span className="rounded bg-white/15 px-2 py-0.5 text-[10px] font-bold tracking-wider text-white">
                      FREE PDF
                    </span>
                  </div>

                  <p className="mt-5 text-[11px] font-semibold tracking-wider text-brand-200 uppercase">
                    Ebook Rangkuman
                  </p>
                  <h3 className="mt-1.5 text-2xl leading-snug font-extrabold tracking-tight text-white">
                    Catatan Belajar SKD 2027
                  </h3>
                  <div className="mt-3 h-1 w-12 rounded-full bg-accent-400" />
                  <p className="mt-3 text-xs leading-relaxed text-brand-100">
                    Panduan visual TIU, TKP &amp; TWK — aturan penilaian, trik cepat, dan strategi waktu.
                  </p>
                </div>

                <div className="relative pl-2">
                  <div className="flex flex-wrap gap-1.5">
                    <span className="rounded-md bg-white/12 px-2 py-0.5 text-[10px] font-semibold text-brand-50">
                      TIU
                    </span>
                    <span className="rounded-md bg-white/12 px-2 py-0.5 text-[10px] font-semibold text-brand-50">
                      TKP
                    </span>
                    <span className="rounded-md bg-white/12 px-2 py-0.5 text-[10px] font-semibold text-brand-50">
                      TWK
                    </span>
                  </div>
                  <div className="mt-3 flex items-center justify-between border-t border-white/15 pt-2.5 text-[11px] font-semibold text-accent-300">
                    <span>8 Halaman · PDF</span>
                    <span className="inline-flex items-center gap-1 transition-transform duration-300 group-hover:translate-x-0.5">
                      {bookFooterAction}
                      {access === "unlocked" ? <DownloadIcon className="size-3.5" /> : <LockIcon className="size-3.5" />}
                    </span>
                  </div>
                </div>
              </div>

              {/* Punggung Buku (Spine) */}
              <div
                aria-hidden
                className="absolute inset-y-0 left-0 w-[36px] origin-left rounded-l-sm bg-linear-to-b from-brand-950 via-brand-900 to-brand-950 [transform:rotateY(-90deg)_translateX(-18px)]"
              >
                <div className="flex h-full items-center justify-center">
                  <span className="[writing-mode:vertical-rl] rotate-180 text-[9px] font-bold tracking-[0.2em] text-brand-200/80 uppercase">
                    Catatan Belajar SKD 2027 · AyoASN
                  </span>
                </div>
              </div>

              {/* Sisi Kertas Halaman (Kanan) */}
              <div
                aria-hidden
                className="absolute inset-y-1.5 right-0 w-[34px] origin-right rounded-r-sm border-y border-slate-200 bg-[repeating-linear-gradient(to_right,#f8fafc_0px,#f8fafc_2px,#e2e8f0_2px,#e2e8f0_3px)] [transform:rotateY(90deg)_translateX(17px)]"
              />

              {/* Sampul Belakang */}
              <div
                aria-hidden
                className="absolute inset-0 rounded-r-xl rounded-l-sm bg-brand-950 [transform:translateZ(-18px)]"
              />
            </div>
          </div>

          {/* Bayangan lantai */}
          <div
            aria-hidden
            className="mx-auto mt-4 h-4 w-48 rounded-full bg-brand-950/20 blur-md transition-all duration-500 group-hover:w-44 group-hover:bg-brand-950/15"
          />
        </EbookLink>
        <p className="mt-1 text-center text-xs font-medium text-slate-500">{bookHint}</p>
      </div>

      {/* Narasi & Tombol Aksi */}
      <div>
        <div className="inline-flex items-center gap-2 rounded-full border border-brand-200 bg-white px-3 py-1 text-xs font-bold shadow-xs">
          <span className="rounded-full bg-accent-400 px-2 py-0.5 text-[11px] font-extrabold text-brand-950">
            FREE
          </span>
          <span className="text-brand-800">Bonus Ebook Pembeli Tryout</span>
        </div>

        <h2 id="ebook-gratis-heading" className="mt-3 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
          Catatan Belajar SKD 2027
        </h2>

        <p className="mt-3 text-base leading-relaxed text-slate-600">
          Rangkuman belajar ringkas dan terstruktur untuk menaklukkan{" "}
          <strong className="font-semibold text-slate-800">TIU, TKP, dan TWK</strong> tanpa harus menghafal
          banyak rumus. Gratis untuk member yang sudah login dan menyelesaikan minimal 1 transaksi tryout premium
          atau bundel — langsung terunduh otomatis setelah pembayaran selesai.
        </p>

        <ul className="mt-5 space-y-2.5 text-sm text-slate-700">
          {HIGHLIGHTS.map((item) => (
            <li key={item} className="flex items-start gap-2.5">
              <span
                aria-hidden
                className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-emerald-100 text-xs font-bold text-emerald-700"
              >
                ✓
              </span>
              <span>{item}</span>
            </li>
          ))}
        </ul>

        <div className="mt-7 flex flex-wrap items-center gap-4">
          {access === "unlocked" ? (
            <a
              href={EBOOK_DOWNLOAD_URL}
              download={EBOOK_FILENAME}
              className="inline-flex items-center gap-2.5 rounded-xl bg-brand-600 px-6 py-3.5 text-sm font-bold text-white shadow-md shadow-brand-600/20 transition hover:bg-brand-700 active:translate-y-px"
            >
              <DownloadIcon className="size-4" />
              Download Ebook Gratis (PDF)
            </a>
          ) : access === "locked" ? (
            <a
              href="#paket"
              className="inline-flex items-center gap-2.5 rounded-xl bg-brand-600 px-6 py-3.5 text-sm font-bold text-white shadow-md shadow-brand-600/20 transition hover:bg-brand-700 active:translate-y-px"
            >
              <LockIcon className="size-4" />
              Beli Paket untuk Buka Ebook Gratis
            </a>
          ) : (
            <Link
              href={`/login?next=${encodeURIComponent("/#ebook-gratis")}`}
              className="inline-flex items-center gap-2.5 rounded-xl bg-brand-600 px-6 py-3.5 text-sm font-bold text-white shadow-md shadow-brand-600/20 transition hover:bg-brand-700 active:translate-y-px"
            >
              <LockIcon className="size-4" />
              Masuk untuk Download Gratis
            </Link>
          )}
          <span className="text-xs font-medium text-slate-500">
            8 halaman · 1,9 MB · {access === "unlocked" ? "Siap diunduh" : "Otomatis terunduh setelah transaksi"}
          </span>
        </div>
      </div>
    </div>
  );
}

function EbookLink({
  href,
  download,
  ariaLabel,
  className,
  children,
}: {
  href: string;
  download: boolean;
  ariaLabel: string;
  className: string;
  children: React.ReactNode;
}) {
  if (download) {
    return (
      <a href={href} download={EBOOK_FILENAME} aria-label={ariaLabel} className={className}>
        {children}
      </a>
    );
  }
  if (href.startsWith("#")) {
    return (
      <a href={href} aria-label={ariaLabel} className={className}>
        {children}
      </a>
    );
  }
  return (
    <Link href={href} aria-label={ariaLabel} className={className}>
      {children}
    </Link>
  );
}

function DownloadIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M12 3v12" />
      <path d="m7 10 5 5 5-5" />
      <path d="M5 20h14" />
    </svg>
  );
}

function LockIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  );
}
