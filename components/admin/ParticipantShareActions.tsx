"use client";

import { useEffect, useRef, useState } from "react";

interface ParticipantShareActionsProps {
  name: string | null;
  email: string | null;
  eventTitle: string;
  scheduleText: string;
  simulationUrl: string;
}

const btnCls =
  "inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium " +
  "text-slate-700 hover:bg-slate-50";

export function ParticipantShareActions({
  name,
  email,
  eventTitle,
  scheduleText,
  simulationUrl,
}: ParticipantShareActionsProps) {
  const [copied, setCopied] = useState<"link" | "msg" | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const displayName = name?.trim() || email || "Peserta";
  const accountNote = email ? ` (${email})` : "";
  const message = [
    `Halo ${displayName},`,
    `Akun kamu${accountNote} sudah terdaftar sebagai peserta ${eventTitle} (${scheduleText}).`,
    "",
    "Silakan buka link simulasi berikut untuk mulai mengerjakan:",
    simulationUrl,
    ...(email ? ["", `Pastikan login menggunakan akun ${email}.`] : []),
  ].join("\n");

  async function copyText(kind: "link" | "msg", text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(kind);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopied(null), 2000);
    } catch {
      // Abaikan bila izin clipboard ditolak browser.
    }
  }

  const waHref = `https://wa.me/?text=${encodeURIComponent(message)}`;
  const mailHref = email
    ? `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(`Link Simulasi ${eventTitle}`)}&body=${encodeURIComponent(message)}`
    : null;

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <button type="button" onClick={() => copyText("link", simulationUrl)} className={btnCls}>
        {copied === "link" ? "✓ Link tersalin" : "Salin link"}
      </button>
      <button type="button" onClick={() => copyText("msg", message)} className={btnCls}>
        {copied === "msg" ? "✓ Pesan tersalin" : "Salin pesan"}
      </button>
      <a
        href={waHref}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
      >
        WhatsApp ↗
      </a>
      {mailHref && (
        <a
          href={mailHref}
          className="inline-flex items-center gap-1 rounded-md border border-brand-200 bg-brand-50 px-2.5 py-1 text-xs font-medium text-brand-700 hover:bg-brand-100"
        >
          Email ↗
        </a>
      )}
    </div>
  );
}
