"use client";

import { useEffect, useState } from "react";

export interface Activity {
  recent: { name: string | null; title: string; at: string }[];
  week_users: number;
}

const SHOW_MS = 6000;
const GAPS_MS = [5000, 10000, 30000];

function ago(iso: string): string {
  const m = Math.max(1, Math.round((Date.now() - Date.parse(iso)) / 60000));
  if (m < 60) return `${m} menit lalu`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h} jam lalu` : `${Math.round(h / 24)} hari lalu`;
}

/** Notifikasi kiri bawah dari aktivitas tryout sungguhan (nama disingkat, mis. "Budi S."). Setiap data tampil sekali. */
export function ActivityToast({ activity }: { activity: Activity }) {
  const [current, setCurrent] = useState<{ text: string; sub?: string } | null>(null);
  const [visible, setVisible] = useState(false);
  const [closed, setClosed] = useState(false);

  useEffect(() => {
    const items: { text: string; sub?: string }[] = activity.recent.map((r) => ({
      text: `${r.name ?? "Seorang peserta"} baru saja menyelesaikan ${r.title}`,
      sub: ago(r.at),
    }));
    if (activity.week_users >= 5) {
      items.splice(Math.min(2, items.length), 0, { text: `${activity.week_users} peserta berlatih di AyoASN minggu ini` });
    }
    if (items.length === 0) return;

    let i = 0;
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      if (i >= items.length) return;
      setCurrent(items[i++]);
      setVisible(true);
      timer = setTimeout(() => {
        setVisible(false); // isi tetap ada selama animasi keluar
        timer = setTimeout(next, GAPS_MS[Math.floor(Math.random() * GAPS_MS.length)]);
      }, SHOW_MS);
    };
    timer = setTimeout(next, 5000);
    return () => clearTimeout(timer);
  }, [activity]);

  if (closed || !current) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed bottom-20 left-4 z-40 flex sm:bottom-4 max-w-[calc(100vw-2rem)] items-start gap-3 rounded-xl border border-slate-200 bg-white p-3 pr-2 shadow-lg transition-all duration-500 motion-reduce:transition-none sm:max-w-sm ${
        visible ? "translate-y-0 opacity-100 starting:translate-y-6 starting:opacity-0" : "pointer-events-none translate-y-6 opacity-0"
      }`}
    >
      <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-600">
        ✓
      </span>
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-medium text-slate-800">{current.text}</p>
        {current.sub && <p className="mt-0.5 text-xs text-slate-500">{current.sub}</p>}
      </div>
      <button
        type="button"
        onClick={() => setClosed(true)}
        aria-label="Tutup notifikasi"
        className="rounded-md px-1.5 text-lg leading-none text-slate-400 hover:bg-slate-100 hover:text-slate-600"
      >
        ×
      </button>
    </div>
  );
}
