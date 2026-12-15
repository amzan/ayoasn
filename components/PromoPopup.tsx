"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { Popup } from "@/lib/popups";

const DELAY_MS = 1500;
/** Setelah ditutup, pop up yang sama tidak muncul lagi selama ini. */
const DISMISS_MS = 86_400_000;
// Jangan mengganggu ujian, pembayaran, login, atau panel admin.
const HIDDEN_PATHS = ["/ujian", "/admin", "/bayar", "/login", "/mfa", "/atur-password"];

const key = (id: string) => `ayoasn-popup-${id}`;

function dismissed(id: string) {
  try {
    return Date.now() - Number(localStorage.getItem(key(id))) < DISMISS_MS;
  } catch {
    return false;
  }
}

function isLive(p: Popup) {
  const now = Date.now();
  return (!p.starts_at || Date.parse(p.starts_at) <= now) && (!p.ends_at || Date.parse(p.ends_at) > now);
}

/** Iklan pop up dari admin: paling banyak satu per kunjungan; tutup lewat ×, Esc, atau klik di luar poster. */
export function PromoPopup({ popups }: { popups: Popup[] }) {
  const pathname = usePathname();
  const dialog = useRef<HTMLDialogElement>(null);
  const shown = useRef(false);
  const [popup, setPopup] = useState<Popup | null>(null);
  const hidden = HIDDEN_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  useEffect(() => {
    if (hidden || shown.current) return;
    const timer = setTimeout(() => {
      // Tidak perlu mengiklankan halaman yang sedang dibuka.
      const next = popups.find((p) => isLive(p) && p.link_url !== pathname && !dismissed(p.id));
      if (!next) return;
      shown.current = true;
      setPopup(next);
    }, DELAY_MS);
    return () => clearTimeout(timer);
  }, [popups, pathname, hidden]);

  useEffect(() => {
    const el = dialog.current;
    if (!popup || hidden || !el || el.open) return;
    el.showModal();
    el.focus(); // bukan tautan pertama, agar tidak ada garis fokus di atas poster
  }, [popup, hidden]);

  if (!popup || hidden) return null;

  const close = () => dialog.current?.close();
  const onClose = () => {
    try {
      localStorage.setItem(key(popup.id), String(Date.now()));
    } catch {}
    setPopup(null);
  };

  // Poster bisa berupa URL luar, jadi memakai <img> biasa.
  const poster = (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={popup.image_url} alt={popup.title} className="mx-auto block max-h-[calc(100dvh-12rem)] w-auto max-w-full" />
  );
  const external = popup.link_url?.startsWith("http");
  const linkProps = external ? { target: "_blank", rel: "noopener noreferrer" } : {};

  return (
    <dialog
      ref={dialog}
      tabIndex={-1}
      aria-label={popup.title}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
      className="m-auto w-fit max-w-[min(28rem,calc(100vw-2rem))] overflow-hidden rounded-2xl bg-white p-0 shadow-2xl outline-none! backdrop:bg-slate-950/70"
    >
      <div>
        {/* Bar terpisah agar tombol tutup tidak menutupi isi poster. */}
        <div className="flex justify-end p-1">
          <button
            type="button"
            onClick={close}
            aria-label="Tutup iklan"
            className="grid size-10 place-items-center rounded-full text-slate-700 hover:bg-slate-100"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" className="size-5" aria-hidden>
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        {popup.link_url ? (
          <>
            <Link href={popup.link_url} onClick={close} {...linkProps} tabIndex={-1} className="block">
              {poster}
            </Link>
            <div className="p-3">
              <Link
                href={popup.link_url}
                onClick={close}
                {...linkProps}
                className="block rounded-xl bg-accent-400 px-5 py-3 text-center font-bold text-brand-900 hover:bg-accent-300"
              >
                {popup.cta_label || "Selengkapnya"}
              </Link>
            </div>
          </>
        ) : (
          poster
        )}
      </div>
    </dialog>
  );
}
