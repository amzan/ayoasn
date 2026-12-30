"use client";

import { useEffect, useState } from "react";

interface TimeLeft {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

function calcTimeLeft(endsMs: number, nowMs: number): TimeLeft | null {
  const diff = endsMs - nowMs;
  if (diff <= 0) return null;
  const totalSeconds = Math.floor(diff / 1000);
  const days = Math.floor(totalSeconds / 86_400);
  const hours = Math.floor((totalSeconds % 86_400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return { days, hours, minutes, seconds };
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Banner hitung mundur Flash Sale; otomatis tersembunyi bila waktu habis. */
export function FlashSaleBanner({
  title,
  discountPercent,
  endsAt,
  nowMs,
}: {
  title: string;
  discountPercent: number;
  endsAt: string;
  /** Waktu server saat render, agar tampilan awal di browser sama dengan HTML dari server. */
  nowMs: number;
}) {
  const endsMs = new Date(endsAt).getTime();
  const [left, setLeft] = useState<TimeLeft | null>(() => calcTimeLeft(endsMs, nowMs));

  useEffect(() => {
    const tick = () => setLeft(calcTimeLeft(endsMs, Date.now()));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [endsMs]);

  if (!left) return null;

  const units = [
    ...(left.days > 0 ? [{ label: "Hari", value: pad(left.days) }] : []),
    { label: "Jam", value: pad(left.hours) },
    { label: "Menit", value: pad(left.minutes) },
    { label: "Detik", value: pad(left.seconds) },
  ];

  return (
    <section
      aria-label="Flash Sale"
      className="border-y border-brand-800 bg-linear-to-r from-brand-950 via-brand-800 to-brand-950 text-white"
    >
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 py-4 sm:flex-row">
        <div className="flex flex-wrap items-center justify-center gap-3 text-center sm:justify-start sm:text-left">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-accent-400 px-3 py-1 text-xs font-extrabold tracking-wide text-brand-950 uppercase shadow-sm">
            <span aria-hidden className="size-2 animate-pulse rounded-full bg-brand-950" />
            Diskon {discountPercent}%
          </span>
          <div>
            <p className="text-base font-extrabold tracking-tight sm:text-lg">{title}</p>
            <p className="text-xs text-brand-200">Potongan otomatis saat checkout sebelum waktu habis</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5" aria-live="off" aria-label="Sisa waktu Flash Sale">
            {units.map((u, idx) => (
              <div key={u.label} className="flex items-center gap-1.5">
                <div className="flex min-w-[3.1rem] flex-col items-center rounded-lg bg-white/10 px-2 py-1.5 ring-1 ring-white/15">
                  <span className="text-base leading-none font-extrabold tabular-nums text-accent-300 sm:text-lg">
                    {u.value}
                  </span>
                  <span className="mt-1 text-[10px] font-medium tracking-wider text-brand-200 uppercase">
                    {u.label}
                  </span>
                </div>
                {idx < units.length - 1 && (
                  <span aria-hidden className="text-sm font-bold text-brand-300">
                    :
                  </span>
                )}
              </div>
            ))}
          </div>

          <a
            href="#paket"
            className="hidden shrink-0 rounded-xl bg-accent-400 px-4 py-2.5 text-xs font-extrabold text-brand-950 shadow transition hover:bg-accent-300 md:inline-block"
          >
            Ambil Promo
          </a>
        </div>
      </div>
    </section>
  );
}
