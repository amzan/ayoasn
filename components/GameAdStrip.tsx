import Link from "next/link";
import { GAME_URL } from "@/lib/env";

/** Banner iklan kecil Meowi Quest di bawah hero; versi besarnya ada di GameBanner. */
export function GameAdStrip() {
  return (
    <aside aria-label="Meowi Quest" className="mx-auto max-w-3xl px-4 py-5">
      <Link
        href={GAME_URL}
        className="group relative flex h-24 items-center gap-3 overflow-hidden rounded-2xl bg-linear-to-r from-brand-600 to-brand-950 pr-3 text-white shadow-lg ring-2 ring-accent-400 transition-shadow hover:shadow-xl sm:gap-4 sm:pr-5"
      >
        {/* Potongan banner-meowi.svg yang menampilkan Meowi saja, memudar ke kanan. */}
        <span aria-hidden className="relative h-full w-24 shrink-0 overflow-hidden mask-r-from-75% max-[359px]:w-20 sm:w-40">
          {/* eslint-disable-next-line @next/next/no-img-element -- SVG lokal, tidak perlu optimasi gambar */}
          <img
            src="/images/banner-meowi.svg"
            alt=""
            width={1200}
            height={480}
            className="absolute -top-5 left-1/2 h-[200px] w-[500px] max-w-none -translate-x-1/2"
          />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-base leading-tight font-extrabold whitespace-nowrap text-accent-400 sm:text-xl">Meowi Quest</span>
          <span className="mt-1 block text-xs leading-snug text-brand-100 sm:text-sm">
            <span className="max-[359px]:hidden">Main sambil latihan soal. </span>Diskon hingga <strong className="text-white">55%</strong>
          </span>
        </span>
        <span className="shrink-0 rounded-lg bg-accent-400 px-3 py-2 text-xs font-extrabold text-brand-950 transition group-hover:bg-accent-300 sm:px-4 sm:text-sm">
          Main<span className="hidden sm:inline"> sekarang</span>
        </span>
        <span aria-hidden className="kilau-kaca" />
      </Link>
    </aside>
  );
}
