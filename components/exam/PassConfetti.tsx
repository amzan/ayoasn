"use client";

import { useEffect } from "react";
import { launchConfetti } from "@/lib/confetti";

const KEY = "ayo_just_finished";

/** Dipanggil saat ujian selesai, agar confetti hanya muncul sekali dan bukan saat membuka hasil lama. */
export function markJustFinished(attemptId: string) {
  try {
    sessionStorage.setItem(KEY, attemptId);
  } catch {
    // Penyimpanan diblokir browser: lewati confetti.
  }
}

/** Confetti untuk peserta yang baru saja menyelesaikan tryout dan lulus. */
export function PassConfetti({ attemptId }: { attemptId: string }) {
  useEffect(() => {
    try {
      if (sessionStorage.getItem(KEY) !== attemptId) return;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      // Penanda dihapus setelah animasi selesai, bukan di awal: Strict Mode menjalankan effect dua kali.
      return launchConfetti(() => sessionStorage.removeItem(KEY));
    } catch {
      // Penyimpanan diblokir browser.
    }
  }, [attemptId]);
  return null;
}
