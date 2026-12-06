"use client";

import { useEffect, useId, useState } from "react";

/** Tombol burger (khusus HP) yang membuka panel menu di bawah header. Isi panel dirender di server. */
export function MobileMenu({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="sm:hidden">
      <button
        type="button"
        aria-label={open ? "Tutup menu" : "Buka menu"}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
        className="grid size-10 place-items-center rounded-lg text-slate-700 hover:bg-slate-100"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" className="size-6" aria-hidden>
          {open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
        </svg>
      </button>
      {open && (
        <>
          {/* absolute, bukan fixed: backdrop-blur di header membuat elemen fixed terkurung di dalam header. */}
          <div className="absolute inset-x-0 top-14 z-30 h-dvh bg-slate-900/20" onClick={() => setOpen(false)} aria-hidden />
          <div
            id={panelId}
            // Tutup setelah memilih tautan.
            onClick={(e) => (e.target as HTMLElement).closest("a") && setOpen(false)}
            className="absolute inset-x-0 top-14 z-40 max-h-[calc(100dvh-3.5rem)] overflow-y-auto border-b border-slate-200 bg-white px-4 py-3 shadow-lg"
          >
            {children}
          </div>
        </>
      )}
    </div>
  );
}
