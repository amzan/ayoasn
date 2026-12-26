import { EBOOK_DOWNLOAD_URL } from "@/lib/ebook";

/** Tautan bonus Catatan SKD CPNS 2026 di halaman pesanan yang sudah lunas. */
export function EbookBonus() {
  return (
    <div className="mt-5 rounded-xl border border-brand-200 bg-brand-50/70 p-4 text-left">
      <div className="flex items-center gap-2">
        <span className="rounded-full bg-accent-400 px-2 py-0.5 text-[11px] font-extrabold text-brand-950">
          FREE
        </span>
        <p className="text-sm font-bold text-brand-900">Bonus: Catatan SKD CPNS 2026</p>
      </div>
      <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
        Ebook gratis dan template Excel siap diunduh. Klik tombol di bawah untuk membuka foldernya di Google Drive.
      </p>
      <a
        href={EBOOK_DOWNLOAD_URL}
        target="_blank"
        rel="noopener"
        className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-brand-600 bg-white px-3.5 py-2 text-xs font-semibold text-brand-700 hover:bg-brand-50"
      >
        Unduh Catatan SKD CPNS 2026
      </a>
    </div>
  );
}
