"use client";

import Image from "next/image";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

// Event Chromium (Android, desktop); belum ada di tipe DOM bawaan.
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const DISMISS_KEY = "ayoasn-install-dismissed";
const DISMISS_DAYS = 7;
// Jangan menutupi layar ujian atau panel admin.
const HIDDEN_PATHS = ["/ujian", "/admin", "/bayar", "/mfa"];

function isStandalone() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function recentlyDismissed() {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY));
    return at > 0 && Date.now() - at < DISMISS_DAYS * 86_400_000;
  } catch {
    return false;
  }
}

/** iPhone/iPad tidak punya tombol install otomatis: tampilkan petunjuk "Tambah ke Layar Utama". */
function isIos() {
  const ua = navigator.userAgent;
  return /iphone|ipad|ipod/i.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
}

/** Daftarkan service worker + banner "Install Aplikasi AyoASN" (Android/Chromium: prompt asli; iOS: petunjuk). */
export function InstallPrompt() {
  const pathname = usePathname();
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [mode, setMode] = useState<"prompt" | "ios" | null>(null);
  const [showSteps, setShowSteps] = useState(false);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {});
    }
    if (isStandalone()) return;

    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
      if (!recentlyDismissed()) setMode("prompt");
    };
    const onInstalled = () => {
      setDeferred(null);
      setMode(null);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    // Beri waktu halaman tampil dulu sebelum banner muncul.
    const timer = window.setTimeout(() => {
      if (isIos() && !recentlyDismissed()) setMode("ios");
    }, 2500);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
      window.clearTimeout(timer);
    };
  }, []);

  if (!mode || HIDDEN_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {}
    setMode(null);
  };

  const install = async () => {
    if (mode === "ios") return setShowSteps((s) => !s);
    if (!deferred) return;
    await deferred.prompt();
    const { outcome } = await deferred.userChoice;
    setDeferred(null);
    if (outcome === "accepted") setMode(null);
    else dismiss();
  };

  return (
    <div
      role="dialog"
      aria-label="Install aplikasi AyoASN"
      className="fixed inset-x-3 bottom-19 z-50 mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-4 shadow-xl sm:inset-x-auto sm:right-4 sm:bottom-4"
    >
      <div className="flex items-start gap-3">
        <Image src="/pwa/icon-192.png" alt="" width={48} height={48} className="size-12 shrink-0 rounded-xl" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-slate-900">Install Aplikasi AyoASN di perangkatmu</p>
          <p className="mt-1 inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">
            <svg viewBox="0 0 20 20" fill="currentColor" className="size-3.5" aria-hidden>
              <path
                fillRule="evenodd"
                d="M10 1.5 3 4.3v5.2c0 4.2 3 7.7 7 9 4-1.3 7-4.8 7-9V4.3L10 1.5Zm3.7 6.2a.8.8 0 0 0-1.2-1l-3.4 4-1.6-1.6a.8.8 0 1 0-1.1 1.1l2.2 2.2a.8.8 0 0 0 1.2 0l3.9-4.7Z"
                clipRule="evenodd"
              />
            </svg>
            Terpercaya
          </p>
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Tutup"
          className="-mt-1 -mr-1 grid size-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" className="size-5" aria-hidden>
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>

      {showSteps && (
        <ol className="mt-3 list-decimal space-y-1 rounded-lg bg-slate-50 py-2 pr-3 pl-8 text-sm text-slate-700">
          <li>
            Ketuk ikon <b>Bagikan</b>{" "}
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="inline size-4 align-text-bottom" aria-hidden>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 3v12m0-12-4 4m4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
            </svg>{" "}
            di bilah browser.
          </li>
          <li>
            Pilih <b>Tambah ke Layar Utama</b> (Add to Home Screen).
          </li>
          <li>
            Ketuk <b>Tambah</b>. Ikon AyoASN muncul di layar utama.
          </li>
        </ol>
      )}

      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={dismiss}
          className="flex-1 rounded-lg border border-slate-300 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Nanti saja
        </button>
        <button
          type="button"
          onClick={install}
          className="flex-1 rounded-lg bg-brand-600 py-2 text-sm font-semibold text-white hover:bg-brand-700"
        >
          {mode === "ios" ? (showSteps ? "Tutup petunjuk" : "Cara install") : "Install"}
        </button>
      </div>
    </div>
  );
}
