import Link from "next/link";
import { GAME_URL } from "@/lib/env";

/** Ajakan main Meowi Quest: seluruh banner adalah satu tautan ke game. */
export function GameBanner() {
  return (
    <Link
      href={GAME_URL}
      className="group relative mt-8 block h-[480px] overflow-hidden rounded-3xl bg-brand-950 text-center text-white shadow-xl ring-2 ring-accent-400 transition-shadow hover:shadow-2xl"
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- SVG lokal, tidak perlu optimasi gambar */}
      <img
        src="/images/banner-meowi.svg"
        alt=""
        width={1200}
        height={480}
        loading="lazy"
        className="absolute inset-0 size-full object-cover object-[54%_100%] sm:object-center"
      />

      <div className="absolute right-2 top-3 grid size-32 rotate-6 place-items-center sm:left-[calc(50%+11rem)] sm:right-auto sm:top-6 sm:size-44">
        <svg aria-hidden viewBox="-50 -50 100 100" className="absolute inset-0 size-full drop-shadow-lg">
          <g fill="#ffd900" stroke="#102451" strokeWidth="2.5" strokeLinejoin="round">
            <path d={BURST} />
          </g>
        </svg>
        <p className="relative leading-tight font-extrabold text-brand-950">
          <span className="block text-[0.68rem] uppercase sm:text-sm">Ada reward!</span>
          <span className="block text-[0.72rem] sm:text-sm">Diskon hingga</span>
          <span className="block text-3xl leading-none sm:text-5xl">55%</span>
        </p>
      </div>

      <div className="absolute inset-x-0 bottom-5 flex flex-col items-center px-4">
        <h3 className="w-full max-w-[540px]">
          <svg role="img" aria-label="Meowi Quest" viewBox="0 0 540 112" className="block w-full overflow-visible">
            <defs>
              <linearGradient id="judul-meowi" x2="0" y2="1">
                <stop offset="0.52" stopColor="#fffbe0" />
                <stop offset="0.52" stopColor="#ffd900" />
                <stop offset="1" stopColor="#f6a91c" />
              </linearGradient>
            </defs>
            <text
              x="270"
              y="82"
              textAnchor="middle"
              textLength="516"
              wordSpacing="14"
              fontSize="86"
              fontWeight="800"
              fill="url(#judul-meowi)"
              stroke="#102451"
              strokeWidth="16"
              strokeLinejoin="round"
              paintOrder="stroke"
            >
              Meowi Quest
            </text>
          </svg>
        </h3>
        <p className="mt-1 max-w-xs text-sm font-semibold text-balance sm:max-w-none sm:text-lg">
          Latihan soal lebih fun bersama Meowi di Catilian City
        </p>
        <span className="mt-3 rounded-xl bg-accent-400 px-6 py-2.5 text-sm font-extrabold text-brand-950 shadow-lg transition group-hover:bg-accent-300">
          Main sekarang
        </span>
      </div>

      <span aria-hidden className="kilau-kaca" />
    </Link>
  );
}

const BURST = `M${Array.from({ length: 32 }, (_, i) => {
  const r = i % 2 ? 41 : 48;
  const a = (i * Math.PI) / 16;
  return `${(r * Math.cos(a)).toFixed(1)} ${(r * Math.sin(a)).toFixed(1)}`;
}).join("L")}Z`;
