"use client";

import { useEffect } from "react";
import { EBOOK_DOWNLOAD_URL, EBOOK_FILENAME } from "@/lib/ebook-constants";

/** Memicu unduhan otomatis Catatan Belajar SKD 2027 sekali per transaksi lunas. */
export function AutoDownloadEbook({ orderId }: { orderId: string }) {
  useEffect(() => {
    const key = `ayoasn_ebook_dl_${orderId}`;
    try {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, "1");
    } catch {
      // Abaikan jika storage diblokir browser; tetap lanjutkan unduhan otomatis.
    }

    const link = document.createElement("a");
    link.href = EBOOK_DOWNLOAD_URL;
    link.download = EBOOK_FILENAME;
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    link.remove();
  }, [orderId]);

  return (
    <div className="mt-5 rounded-xl border border-brand-200 bg-brand-50/70 p-4 text-left">
      <div className="flex items-center gap-2">
        <span className="rounded-full bg-accent-400 px-2 py-0.5 text-[11px] font-extrabold text-brand-950">
          FREE
        </span>
        <p className="text-sm font-bold text-brand-900">Bonus: Catatan Belajar SKD 2027</p>
      </div>
      <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
        Ebook gratis sedang diunduh otomatis ke perangkatmu. Jika belum terunduh, klik tombol di bawah.
      </p>
      <a
        href={EBOOK_DOWNLOAD_URL}
        download={EBOOK_FILENAME}
        className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-brand-600 bg-white px-3.5 py-2 text-xs font-semibold text-brand-700 hover:bg-brand-50"
      >
        Unduh Catatan Belajar SKD 2027 (PDF)
      </a>
    </div>
  );
}
