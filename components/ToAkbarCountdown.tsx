"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

interface TimeLeft {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

function calcLeft(targetMs: number, nowMs: number): TimeLeft | null {
  const diff = targetMs - nowMs;
  if (diff <= 0) return null;
  const total = Math.floor(diff / 1000);
  return {
    days: Math.floor(total / 86_400),
    hours: Math.floor((total % 86_400) / 3600),
    minutes: Math.floor((total % 3600) / 60),
    seconds: total % 60,
  };
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Hitung mundur pengumuman/pendaftaran (upcoming) atau pelaksanaan tes (open) di /toakbar. */
export function ToAkbarCountdown({
  phase,
  startsAt,
  endsAt,
  nowMs,
}: {
  phase: "upcoming" | "open" | "ended";
  startsAt: string;
  endsAt: string;
  /** Waktu server saat render, agar tampilan awal di browser sama dengan HTML dari server. */
  nowMs: number;
}) {
  const router = useRouter();
  const targetMs = phase === "upcoming" ? new Date(startsAt).getTime() : new Date(endsAt).getTime();
  const [left, setLeft] = useState<TimeLeft | null>(() => (phase === "ended" ? null : calcLeft(targetMs, nowMs)));
  const refreshedRef = useRef(false);

  useEffect(() => {
    if (phase === "ended") return;
    refreshedRef.current = false;
    const tick = () => {
      const next = calcLeft(targetMs, Date.now());
      setLeft(next);
      if (!next && !refreshedRef.current) {
        refreshedRef.current = true;
        router.refresh();
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [phase, targetMs, router]);

  if (phase === "ended" || !left) return null;

  const isOpen = phase === "open";
  const units = [
    ...(left.days > 0 ? [{ label: "Hari", value: pad(left.days) }] : []),
    { label: "Jam", value: pad(left.hours) },
    { label: "Menit", value: pad(left.minutes) },
    { label: "Detik", value: pad(left.seconds) },
  ];

  return (
    <div
      className={`mt-4 rounded-xl border p-3.5 ${
        isOpen ? "border-red-200 bg-red-50/80" : "border-brand-200 bg-brand-50/70"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <p className={`text-xs font-bold uppercase tracking-wide ${isOpen ? "text-red-700" : "text-brand-800"}`}>
          {isOpen ? "Sesi Tes Berakhir Dalam" : "Penutupan Pengumuman & Mulai Tes"}
        </p>
        {isOpen && (
          <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-700">
            <span className="size-1.5 animate-pulse rounded-full bg-red-600" />
            LIVE
          </span>
        )}
      </div>

      <div className="mt-2.5 grid grid-cols-4 gap-2" aria-live="off">
        {units.map((u) => (
          <div
            key={u.label}
            className="flex flex-col items-center rounded-lg border border-white/80 bg-white py-2 shadow-2xs"
          >
            <span className={`text-lg leading-none font-extrabold tabular-nums ${isOpen ? "text-red-700" : "text-brand-900"}`}>
              {u.value}
            </span>
            <span className="mt-1 text-[10px] font-semibold text-slate-500 uppercase">{u.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
