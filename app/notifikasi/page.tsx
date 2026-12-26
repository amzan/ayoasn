import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Notifikasi", robots: { index: false, follow: false } };

export default function NotificationsPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-8">
        <h1 className="mb-4 text-xl font-bold">Notifikasi</h1>
        <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-white" />}>
          <Notifications />
        </Suspense>
      </main>
      <SiteFooter />
    </>
  );
}

interface Notification {
  id: string;
  title: string;
  body: string;
  href: string | null;
  at: string;
  is_read: boolean;
}

async function Notifications() {
  await requireUser("/notifikasi");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("my_notifications");
  if (error) {
    return <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">Gagal memuat notifikasi.</p>;
  }
  const items = (data ?? []) as Notification[];
  // Ditampilkan dulu (yang belum dibaca tetap disorot di halaman ini), lalu ditandai dibaca.
  if (items.some((n) => !n.is_read)) await supabase.rpc("mark_notifications_read");

  if (items.length === 0) {
    return (
      <p className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500 shadow-sm">
        Belum ada notifikasi. Artikel baru, tryout baru, dan kabar transaksimu akan muncul di sini.
      </p>
    );
  }

  const fmt = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" });
  return (
    <ul className="divide-y rounded-2xl border border-slate-200 bg-white shadow-sm">
      {items.map((n) => {
        const content = (
          <>
            <div className="flex items-start gap-2">
              {!n.is_read && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-brand-600" aria-label="Belum dibaca" />}
              <p className="flex-1 font-semibold">{n.title}</p>
              <time dateTime={n.at} className="shrink-0 text-xs text-slate-500">
                {fmt.format(new Date(n.at))}
              </time>
            </div>
            <p className="mt-1 text-sm text-slate-600">{n.body}</p>
          </>
        );
        const cls = `block px-4 py-3 ${n.is_read ? "" : "bg-brand-50/50"}`;
        return (
          <li key={n.id}>
            {n.href?.startsWith("/api/") ? (
              <a href={n.href} target="_blank" rel="noopener" className={`${cls} hover:bg-slate-50`}>
                {content}
              </a>
            ) : n.href ? (
              <Link href={n.href} className={`${cls} hover:bg-slate-50`}>
                {content}
              </Link>
            ) : (
              <div className={cls}>{content}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
