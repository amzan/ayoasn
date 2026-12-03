"use client";

import Script from "next/script";
import { useEffect, useRef, useState } from "react";
import { TURNSTILE_SITE_KEY } from "@/lib/env";

declare global {
  interface Window {
    turnstile?: {
      render(el: HTMLElement, options: Record<string, unknown>): string;
      reset(id: string): void;
      remove(id: string): void;
    };
  }
}

/**
 * Widget Cloudflare Turnstile. Token sekali pakai: naikkan `resetSignal` setelah tiap kiriman.
 * Verifikasi token dilakukan Supabase Auth (Attack Protection → CAPTCHA), bukan di sini.
 */
export function Turnstile({ onToken, resetSignal }: { onToken: (token: string | null) => void; resetSignal: number }) {
  const el = useRef<HTMLDivElement>(null);
  const widget = useRef<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!ready || !el.current || !window.turnstile) return;
    widget.current = window.turnstile.render(el.current, {
      sitekey: TURNSTILE_SITE_KEY,
      language: "id",
      callback: (token: string) => onToken(token),
      "expired-callback": () => onToken(null),
      "error-callback": () => onToken(null),
    });
    return () => {
      if (widget.current) window.turnstile?.remove(widget.current);
      widget.current = null;
    };
  }, [ready, onToken]);

  useEffect(() => {
    if (resetSignal && widget.current) {
      window.turnstile?.reset(widget.current);
      onToken(null);
    }
  }, [resetSignal, onToken]);

  return (
    <>
      <Script
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        onReady={() => setReady(true)}
      />
      <div ref={el} className="flex min-h-[65px] justify-center" />
    </>
  );
}
