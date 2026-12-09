"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Mode lock-down (simulasi CAT BKN) di browser: layar penuh, lalu setiap kali peserta keluar dari layar
 * ujian (pindah aplikasi/tab, jendela lain, keluar layar penuh) dicatat sebagai pelanggaran dan ujian
 * ditutup layar peringatan sampai peserta kembali. Browser tidak bisa benar-benar memblokir aplikasi lain,
 * jadi yang dilakukan adalah mendeteksi + memperingatkan. Pilihan & jumlah pelanggaran disimpan per
 * percobaan di localStorage agar tetap ada setelah halaman dimuat ulang.
 */
export type LockdownChoice = "unset" | "on" | "off";

interface Stored {
  on: boolean;
  violations: number;
}

const key = (attemptId: string) => `ayoasn-lockdown:${attemptId}`;

function read(attemptId: string): Stored | null {
  try {
    const raw = localStorage.getItem(key(attemptId));
    return raw ? (JSON.parse(raw) as Stored) : null;
  } catch {
    return null;
  }
}

function write(attemptId: string, value: Stored) {
  try {
    localStorage.setItem(key(attemptId), JSON.stringify(value));
  } catch {}
}

const fullscreenSupported = () => typeof document !== "undefined" && !!document.documentElement.requestFullscreen;
const isFullscreen = () => !!document.fullscreenElement;

async function enterFullscreen() {
  if (!fullscreenSupported() || isFullscreen()) return;
  try {
    await document.documentElement.requestFullscreen({ navigationUI: "hide" });
  } catch {
    // Ditolak browser (mis. iPhone): lock-down tetap jalan lewat deteksi pindah aplikasi.
  }
}

/** enabled = false (Latihan Materi): tanpa dialog & tanpa lock-down. */
export function useLockdown(attemptId: string, enabled = true) {
  // null = belum dibaca dari localStorage (render server / sebelum hydrate).
  const [choice, setChoice] = useState<LockdownChoice | null>(null);
  const [violations, setViolations] = useState(0);
  /** true = peserta sedang/baru saja keluar dari layar ujian; ujian ditutup peringatan. */
  const [away, setAway] = useState(false);
  const lastViolation = useRef(0);

  useEffect(() => {
    const s = enabled ? read(attemptId) : { on: false, violations: 0 };
    const restore = () => {
      setChoice(s ? (s.on ? "on" : "off") : "unset");
      setViolations(s?.violations ?? 0);
      // Dimuat ulang saat lock-down aktif: layar penuh hilang, minta peserta kembali ke layar penuh.
      if (s?.on && fullscreenSupported()) setAway(true);
    };
    restore();
  }, [attemptId, enabled]);

  const choose = useCallback(
    async (on: boolean) => {
      write(attemptId, { on, violations: 0 });
      setChoice(on ? "on" : "off");
      setViolations(0);
      if (on) await enterFullscreen();
    },
    [attemptId],
  );

  const resume = useCallback(async () => {
    await enterFullscreen();
    setAway(false);
  }, []);

  useEffect(() => {
    if (choice !== "on") return;

    const violate = () => {
      // Pindah aplikasi memicu blur + visibilitychange + keluar layar penuh sekaligus: hitung sekali.
      const now = Date.now();
      setAway(true);
      if (now - lastViolation.current < 1500) return;
      lastViolation.current = now;
      setViolations((n) => {
        write(attemptId, { on: true, violations: n + 1 });
        return n + 1;
      });
    };
    const onVisibility = () => document.visibilityState === "hidden" && violate();
    const onFullscreen = () => !isFullscreen() && violate();
    const block = (e: Event) => e.preventDefault();

    document.addEventListener("visibilitychange", onVisibility);
    document.addEventListener("fullscreenchange", onFullscreen);
    window.addEventListener("blur", violate);
    // Seperti CAT: tanpa salin/tempel dan menu klik kanan.
    for (const ev of ["copy", "cut", "paste", "contextmenu"]) document.addEventListener(ev, block);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      document.removeEventListener("fullscreenchange", onFullscreen);
      window.removeEventListener("blur", violate);
      for (const ev of ["copy", "cut", "paste", "contextmenu"]) document.removeEventListener(ev, block);
    };
  }, [choice, attemptId]);

  // Keluar dari layar penuh saat meninggalkan halaman ujian (mis. ke halaman hasil).
  useEffect(
    () => () => {
      if (typeof document !== "undefined" && isFullscreen()) void document.exitFullscreen().catch(() => {});
    },
    [],
  );

  return { choice, violations, away: choice === "on" && away, choose, resume, fullscreen: fullscreenSupported() };
}
