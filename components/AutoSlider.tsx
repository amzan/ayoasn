"use client";

import { useEffect, useRef, useState } from "react";

const INTERVAL_MS = 5000;

/**
 * Daftar <li> dalam satu baris geser: 1 kartu (HP), 2 (tablet), 3 (desktop). Maju satu kartu tiap 5 detik,
 * kembali ke awal di ujung. Berhenti saat disorot/disentuh/difokuskan, dijeda, atau "kurangi gerakan" aktif.
 */
export function AutoSlider({ label, children }: { label: string; children: React.ReactNode }) {
  const list = useRef<HTMLUListElement>(null);
  const [held, setHeld] = useState(false);
  const [paused, setPaused] = useState(false);
  const [overflow, setOverflow] = useState(true);
  const [clicks, setClicks] = useState(0); // klik panah mengulang hitungan 5 detik

  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setOverflow(el.scrollWidth > el.clientWidth + 2));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (held || paused || !overflow || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = setInterval(() => {
      if (!document.hidden) move(list.current, 1);
    }, INTERVAL_MS);
    return () => clearInterval(id);
  }, [held, paused, overflow, clicks]);

  const go = (dir: 1 | -1) => {
    move(list.current, dir);
    setClicks((n) => n + 1);
  };
  const button = "grid size-9 place-items-center rounded-full border border-slate-300 bg-white text-slate-700 hover:bg-slate-50";

  return (
    <div role="region" aria-label={label}>
      <ul
        ref={list}
        onPointerEnter={() => setHeld(true)}
        onPointerLeave={() => setHeld(false)}
        onFocus={(e) => e.target.matches(":focus-visible") && setHeld(true)}
        onBlur={() => setHeld(false)}
        className="flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain py-1 [scrollbar-width:none] *:w-full *:shrink-0 *:snap-start sm:*:w-[calc((100%-0.75rem)/2)] lg:*:w-[calc((100%-1.5rem)/3)]"
      >
        {children}
      </ul>
      {overflow && (
        <div className="mt-2 flex justify-center gap-2">
          <button type="button" onClick={() => go(-1)} aria-label="Sebelumnya" className={button}>
            ‹
          </button>
          <button
            type="button"
            onClick={() => setPaused(!paused)}
            aria-label={paused ? "Putar geser otomatis" : "Jeda geser otomatis"}
            className={`${button} text-xs motion-reduce:hidden`}
          >
            {paused ? "▶" : "❚❚"}
          </button>
          <button type="button" onClick={() => go(1)} aria-label="Berikutnya" className={button}>
            ›
          </button>
        </div>
      )}
    </div>
  );
}

/** Geser satu kartu; dari ujung kembali ke sisi sebaliknya. */
function move(el: HTMLUListElement | null, dir: 1 | -1) {
  const [first, second] = el?.children ?? [];
  if (!el || !(first instanceof HTMLElement) || !(second instanceof HTMLElement)) return;
  const max = el.scrollWidth - el.clientWidth;
  const atEdge = dir === 1 ? el.scrollLeft >= max - 2 : el.scrollLeft <= 2;
  const left = atEdge ? (dir === 1 ? 0 : max) : el.scrollLeft + dir * (second.offsetLeft - first.offsetLeft);
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollTo({ left, behavior: reduce ? "auto" : "smooth" });
}
