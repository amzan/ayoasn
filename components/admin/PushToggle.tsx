"use client";

import { useEffect, useState } from "react";
import { disablePush, enablePush } from "@/app/admin/_actions/push";
import { buttonClass } from "./ui";

type Status = "loading" | "unsupported" | "denied" | "off" | "on";

async function currentStatus(): Promise<Status> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  const reg = await navigator.serviceWorker.getRegistration("/");
  return (await reg?.pushManager.getSubscription()) ? "on" : "off";
}

const HINT: Record<Status, string> = {
  loading: "Memeriksa perangkat ini…",
  unsupported:
    "Browser ini belum mendukung notifikasi. Di iPhone/iPad: tekan Bagikan → Tambah ke Layar Utama, lalu buka AyoASN dari ikon itu.",
  denied: "Notifikasi diblokir. Izinkan notifikasi ayoasn.com di pengaturan browser, lalu muat ulang halaman ini.",
  off: "Dapatkan notifikasi di perangkat ini setiap ada pembayaran yang lunas.",
  on: "Aktif: perangkat ini dikabari setiap ada pembayaran yang lunas.",
};

/** Nyalakan/matikan push notification transaksi untuk perangkat yang sedang dipakai admin. */
export function PushToggle({ publicKey }: { publicKey: string }) {
  const [status, setStatus] = useState<Status>("loading");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    currentStatus().then(setStatus, () => setStatus("unsupported"));
  }, []);

  const enable = async () => {
    if ((await Notification.requestPermission()) !== "granted") return;
    // Didaftarkan oleh InstallPrompt; diulang di sini agar `ready` tidak menunggu selamanya bila gagal.
    await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
    const reg = await navigator.serviceWorker.ready;
    // Langganan lama bisa memakai kunci server yang berbeda.
    await (await reg.pushManager.getSubscription())?.unsubscribe();
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });
    const { endpoint, keys } = sub.toJSON();
    const res = await enablePush({ endpoint, p256dh: keys?.p256dh, auth: keys?.auth });
    if (!res.ok) {
      await sub.unsubscribe();
      setError(res.error);
    }
  };

  const disable = async () => {
    const reg = await navigator.serviceWorker.getRegistration("/");
    const sub = await reg?.pushManager.getSubscription();
    if (!sub) return;
    await sub.unsubscribe();
    const res = await disablePush(sub.endpoint);
    if (!res.ok) setError(res.error);
  };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch {
      setError("Gagal mengubah notifikasi di perangkat ini. Coba lagi.");
    }
    setStatus(await currentStatus().catch(() => "unsupported" as const));
    setBusy(false);
  };

  return (
    <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm shadow-sm">
      <div className="min-w-0 flex-1 basis-60">
        <p className="font-semibold">Notifikasi transaksi</p>
        <p className="text-slate-500">{HINT[status]}</p>
        {error && (
          <p role="alert" className="mt-1 text-red-700">
            {error}
          </p>
        )}
      </div>
      {(status === "off" || status === "on") && (
        <button
          type="button"
          disabled={busy}
          aria-busy={busy}
          onClick={() => run(status === "on" ? disable : enable)}
          className={status === "on" ? buttonClass.secondary : buttonClass.primary}
        >
          {status === "on" ? "Matikan" : "Aktifkan"}
        </button>
      )}
    </div>
  );
}
