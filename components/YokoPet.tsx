"use client";

import { useEffect, useState } from "react";

type YokoStage = "greet" | "joget" | "walk-left" | "pause-left" | "walk-right" | "joget-again";

const STAGE_DURATIONS_MS: Record<YokoStage, number> = {
  greet: 5600,
  joget: 3500,
  "walk-left": 3800,
  "pause-left": 2800,
  "walk-right": 3800,
  "joget-again": 3400,
};

const NEXT_STAGE: Record<YokoStage, YokoStage> = {
  greet: "joget",
  joget: "walk-left",
  "walk-left": "pause-left",
  "pause-left": "walk-right",
  "walk-right": "joget-again",
  "joget-again": "greet",
};

/**
 * Pet animasi interaktif "Yoko" di pojok kanan bawah beranda:
 * menyapa dengan dialog, berjoget, berjalan ke kiri lalu kembali ke kanan, berjoget, dan berulang.
 */
export function YokoPet({ dialogs }: { dialogs: string[] }) {
  const [stage, setStage] = useState<YokoStage>("greet");
  const [dialogIdx, setDialogIdx] = useState(0);
  const [dismissed, setDismissed] = useState(false);

  // Siklus state gerakan Yoko
  useEffect(() => {
    if (dismissed) return;
    const timer = setTimeout(() => {
      setStage((prev) => NEXT_STAGE[prev]);
    }, STAGE_DURATIONS_MS[stage]);
    return () => clearTimeout(timer);
  }, [stage, dismissed]);

  // Ganti kalimat dialog secara berkala
  useEffect(() => {
    if (dismissed || dialogs.length <= 1) return;
    const id = setInterval(() => {
      setDialogIdx((i) => (i + 1) % dialogs.length);
    }, 2800);
    return () => clearInterval(id);
  }, [dialogs.length, dismissed]);

  if (dismissed || dialogs.length === 0) return null;

  const isOnLeft = stage === "walk-left" || stage === "pause-left";
  const isWalking = stage === "walk-left" || stage === "walk-right";
  const isJoget = stage === "joget" || stage === "joget-again";
  const showBubble = stage === "greet" || stage === "pause-left" || isJoget;

  const motionClass = isJoget
    ? "animate-yoko-joget"
    : isWalking
      ? "animate-yoko-walk"
      : "animate-yoko-idle";

  const currentDialog = dialogs[dialogIdx % dialogs.length];

  return (
    <div
      aria-label="Maskot Yoko AyoASN"
      className={`pointer-events-none fixed right-3 bottom-20 z-30 flex flex-col items-end transition-transform duration-[3800ms] ease-in-out motion-reduce:transition-none sm:right-5 sm:bottom-5 ${
        isOnLeft ? "-translate-x-32 sm:-translate-x-64" : "translate-x-0"
      }`}
    >
      {/* Kotak dialog Yoko */}
      <div
        className={`pointer-events-auto relative mb-2 max-w-[220px] rounded-2xl border border-brand-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-800 shadow-lg transition-all duration-300 sm:max-w-[250px] ${
          showBubble ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-2 opacity-0"
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <p className="leading-snug">{currentDialog}</p>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label="Sembunyikan Yoko"
            className="-mt-1 -mr-1 rounded-md px-1 text-sm leading-none text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            ×
          </button>
        </div>
        <span
          aria-hidden
          className="absolute -bottom-1.5 right-8 size-3 rotate-45 border-r border-b border-brand-200 bg-white"
        />
      </div>

      {/* Karakter Yoko transparan + animasi */}
      <button
        type="button"
        onClick={() => setDialogIdx((i) => (i + 1) % dialogs.length)}
        title="Klik Yoko untuk ganti sapaan"
        className="pointer-events-auto relative bg-transparent p-0 cursor-pointer focus-visible:rounded-xl"
      >
        {isJoget && (
          <>
            <span
              aria-hidden
              className="animate-yoko-note pointer-events-none absolute -top-2 left-2 text-sm font-extrabold text-accent-400 drop-shadow"
            >
              ♪
            </span>
            <span
              aria-hidden
              style={{ animationDelay: "0.65s" }}
              className="animate-yoko-note pointer-events-none absolute -top-1 right-2 text-base font-extrabold text-brand-500 drop-shadow"
            >
              ♫
            </span>
          </>
        )}
        <div className={motionClass}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/yoko-pet.png"
            alt="Yoko — Maskot AyoASN"
            className={`h-24 w-auto select-none object-contain drop-shadow-[0_6px_10px_rgba(16,36,81,0.22)] transition-transform duration-300 sm:h-28 ${
              stage === "walk-left" ? "-scale-x-100" : "scale-x-100"
            }`}
          />
        </div>
        <span
          aria-hidden
          className={`mx-auto -mt-1 block h-2 rounded-full bg-brand-950/20 blur-[2px] transition-all duration-300 ${
            isJoget || isWalking ? "w-14 opacity-70" : "w-16 opacity-90"
          }`}
        />
      </button>
    </div>
  );
}
