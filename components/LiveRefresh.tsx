"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * Muat ulang data halaman (server components) tanpa reload: tiap `intervalMs` selama tab terlihat,
 * dan/atau sekali tepat pada waktu `at` (mis. saat acara dibuka).
 */
export function LiveRefresh({ intervalMs, at }: { intervalMs?: number; at?: string }) {
  const router = useRouter();

  useEffect(() => {
    if (!intervalMs) return;
    const id = setInterval(() => {
      if (!document.hidden) router.refresh();
    }, intervalMs);
    return () => clearInterval(id);
  }, [intervalMs, router]);

  useEffect(() => {
    if (!at) return;
    const ms = new Date(at).getTime() - Date.now();
    // setTimeout maksimal ~24,8 hari; di luar itu (atau sudah lewat) tidak perlu dijadwalkan.
    if (ms <= 0 || ms > 2_000_000_000) return;
    const id = setTimeout(() => router.refresh(), ms + 1000);
    return () => clearTimeout(id);
  }, [at, router]);

  return null;
}
