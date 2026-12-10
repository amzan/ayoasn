"use client";

import { useEffect, useRef, useState } from "react";

const INTERVAL_MS = 5000;

/**
 * Daftar <li> dalam satu baris geser: 1 kartu (HP), 2 (tablet), 3 (desktop) per halaman, dengan titik navigasi.
 * Pindah halaman tiap 5 detik lalu kembali ke awal. Berhenti saat disorot/disentuh/difokuskan atau
 * "kurangi gerakan" aktif.
 */
export function AutoSlider({ label, children }: { label: string; children: React.ReactNode }) {
  const list = useRef<HTMLUListElement>(null);
  const [held, setHeld] = useState(false);
  const [pages, setPages] = useState(0);
  const [page, setPage] = useState(0);

  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      setPages(Math.ceil(el.children.length / perView(el)));
      setPage(currentPage(el));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // `page` ikut dipantau: berpindah halaman (titik, geser jari) mengulang hitungan 5 detik.
  useEffect(() => {
    if (held || pages < 2 || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = setInterval(() => {
      if (!document.hidden) goTo(list.current, (page + 1) % pages);
    }, INTERVAL_MS);
    return () => clearInterval(id);
  }, [held, page, pages]);

  return (
    <div role="region" aria-label={label}>
      <ul
        ref={list}
        onScroll={(e) => setPage(currentPage(e.currentTarget))}
        onPointerEnter={() => setHeld(true)}
        onPointerLeave={() => setHeld(false)}
        onFocus={(e) => e.target.matches(":focus-visible") && setHeld(true)}
        onBlur={() => setHeld(false)}
        className="flex snap-x snap-mandatory gap-4 overflow-x-auto overscroll-x-contain py-1 [scrollbar-width:none] *:w-full *:shrink-0 *:snap-start sm:*:w-[calc((100%-1rem)/2)] lg:*:w-[calc((100%-2rem)/3)]"
      >
        {children}
      </ul>
      <div className="mt-3 flex h-6 justify-center">
        {pages > 1 &&
          Array.from({ length: pages }, (_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => goTo(list.current, i)}
              aria-label={`Halaman ${i + 1} dari ${pages}`}
              aria-current={i === page || undefined}
              className="group grid size-6 place-items-center"
            >
              <span
                className={`h-2 rounded-full transition-all motion-reduce:transition-none ${
                  i === page ? "w-5 bg-brand-600" : "w-2 bg-slate-300 group-hover:bg-slate-400"
                }`}
              />
            </button>
          ))}
      </div>
    </div>
  );
}

/** Jarak antar-kartu (lebar kartu + celah). */
function step(el: HTMLElement) {
  const [a, b] = el.children as unknown as HTMLElement[];
  return b ? b.offsetLeft - a.offsetLeft : el.clientWidth;
}

const perView = (el: HTMLElement) => Math.max(1, Math.round(el.clientWidth / step(el)));

function currentPage(el: HTMLElement) {
  // Halaman terakhir bisa tidak penuh, jadi posisinya mentok sebelum awal halaman itu.
  if (el.scrollLeft > 0 && el.scrollLeft >= el.scrollWidth - el.clientWidth - 2) {
    return Math.ceil(el.children.length / perView(el)) - 1;
  }
  return Math.round(el.scrollLeft / (step(el) * perView(el)));
}

function goTo(el: HTMLElement | null, page: number) {
  if (!el) return;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollTo({ left: page * perView(el) * step(el), behavior: reduce ? "auto" : "smooth" });
}
