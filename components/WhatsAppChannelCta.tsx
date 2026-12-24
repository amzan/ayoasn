const WA_CHANNEL_URL = "https://whatsapp.com/channel/0029VbEF2mKLdQeUmUfR5A1C";

/** CTA untuk mengikuti Channel WhatsApp AyoASN di halaman akhir Latihan Materi & Time Rush. */
export function WhatsAppChannelCta() {
  return (
    <section className="rounded-2xl border border-emerald-200 bg-emerald-50/80 p-5 shadow-xs">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-extrabold text-emerald-950">Ikuti Channel WA AyoASN</p>
          <p className="mt-1 text-xs leading-relaxed text-emerald-900">
            Dapatkan update info terbaru dan belajar materi-materi SKD lebih spesifik langsung lewat WhatsApp.
          </p>
        </div>
        <a
          href={WA_CHANNEL_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700"
        >
          Ikuti Channel WA ↗
        </a>
      </div>
    </section>
  );
}
