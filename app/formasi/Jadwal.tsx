import { connection } from "next/server";

// Ringkasan 27 tahap dari Surat Kepala BKN No. 7758/B-KS.04.01/SD/K/2026 (24 November 2026).
export const JADWAL = [
  { tahap: "Pengumuman instansi", mulai: "2026-11-25", akhir: "2026-12-09" },
  { tahap: "Pendaftaran SSCASN", mulai: "2026-11-27", akhir: "2026-12-21", utama: true },
  { tahap: "Seleksi administrasi", mulai: "2026-11-27", akhir: "2027-01-04" },
  { tahap: "Hasil administrasi dan sanggah", mulai: "2027-01-05", akhir: "2027-01-16" },
  { tahap: "Penjadwalan dan lokasi SKD", mulai: "2027-01-17", akhir: "2027-02-01" },
  { tahap: "Pelaksanaan SKD", mulai: "2027-02-02", akhir: "2027-02-21", utama: true },
  { tahap: "Hasil SKD", mulai: "2027-03-01", akhir: "2027-03-07" },
  { tahap: "Penjadwalan dan lokasi SKB", mulai: "2027-03-16", akhir: "2027-03-29" },
  { tahap: "Pelaksanaan SKB", mulai: "2027-03-30", akhir: "2027-04-12", utama: true },
  { tahap: "Hasil akhir dan sanggah", mulai: "2027-04-13", akhir: "2027-05-02" },
  { tahap: "DRH dan usul NIP", mulai: "2027-05-03", akhir: "2027-05-22" },
];

const AWAL = "2026-11-15";
const AKHIR = "2027-05-31";
const BULAN = ["2026-11-01", "2026-12-01", "2027-01-01", "2027-02-01", "2027-03-01", "2027-04-01", "2027-05-01"];

const hari = (d: string) => Date.parse(`${d}T00:00:00Z`) / 864e5;
const pos = (d: string) => Math.min(100, Math.max(0, ((hari(d) - hari(AWAL)) / (hari(AKHIR) - hari(AWAL))) * 100));
const tgl = (d: string, tahun = false) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: tahun ? "numeric" : undefined,
    timeZone: "UTC",
  });

/** Tanggal hari ini di WIB, format YYYY-MM-DD. */
export async function hariIni() {
  await connection();
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
}

/** Sisa hari dari `dari` sampai `ke` (YYYY-MM-DD). */
export const sisaHari = (dari: string, ke: string) => hari(ke) - hari(dari);

export async function Jadwal() {
  const today = await hariIni();
  const status = (j: (typeof JADWAL)[number]) => (today > j.akhir ? "lewat" : today >= j.mulai ? "berjalan" : "nanti");
  const bar = { lewat: "bg-slate-300", berjalan: "bg-accent-400", nanti: "bg-brand-300" };
  const garis = { lewat: "border-slate-300", berjalan: "border-accent-400", nanti: "border-brand-300" };

  return (
    <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
      <div className="hidden grid-cols-[14rem_1fr] gap-x-4 text-[11px] font-semibold text-slate-400 uppercase sm:grid">
        <span />
        <div className="relative h-4">
          {BULAN.map((b) => (
            <span key={b} className="absolute" style={{ left: `${pos(b)}%` }}>
              {new Date(`${b}T00:00:00Z`).toLocaleDateString("id-ID", { month: "short", timeZone: "UTC" })}
            </span>
          ))}
        </div>
      </div>
      <ol className="space-y-2 sm:mt-2 sm:space-y-1">
        {JADWAL.map((j) => {
          const s = status(j);
          return (
            <li
              key={j.tahap}
              className={`border-l-4 py-1 pl-3 sm:grid sm:grid-cols-[14rem_1fr] sm:items-center sm:gap-x-4 sm:border-l-0 sm:py-1.5 sm:pl-0 ${j.utama && s === "nanti" ? "border-brand-600" : garis[s]}`}
            >
              <div className="min-w-0">
                <p
                  className={`text-sm sm:truncate ${j.utama ? "font-bold" : "font-medium"} ${s === "lewat" ? "text-slate-400" : "text-slate-800"}`}
                >
                  {s === "berjalan" && (
                    <span aria-hidden className="mr-1.5 inline-block size-2 rounded-full bg-emerald-500" />
                  )}
                  {j.tahap}
                </p>
                <p className="text-xs text-slate-500">
                  {tgl(j.mulai)} – {tgl(j.akhir, true)}
                  <span className="sr-only">
                    , {s === "lewat" ? "sudah lewat" : s === "berjalan" ? "sedang berjalan" : "berikutnya"}
                  </span>
                </p>
              </div>
              <div className="relative hidden h-6 rounded-md bg-slate-50 sm:block">
                {BULAN.map((b) => (
                  <span
                    key={b}
                    aria-hidden
                    className="absolute inset-y-0 w-px bg-slate-100"
                    style={{ left: `${pos(b)}%` }}
                  />
                ))}
                <span
                  aria-hidden
                  className={`absolute inset-y-1 rounded ${j.utama && s === "nanti" ? "bg-brand-600" : bar[s]}`}
                  style={{ left: `${pos(j.mulai)}%`, width: `max(0.5rem, ${pos(j.akhir) - pos(j.mulai)}%)` }}
                />
                <span
                  aria-hidden
                  className="absolute -inset-y-1 w-0.5 bg-emerald-500"
                  style={{ left: `${pos(today)}%` }}
                />
              </div>
            </li>
          );
        })}
      </ol>
      <p className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
        <span>
          <span className="mr-1 inline-block h-2 w-4 rounded bg-slate-300" /> sudah lewat
        </span>
        <span>
          <span className="mr-1 inline-block h-2 w-4 rounded bg-accent-400" /> sedang berjalan
        </span>
        <span>
          <span className="mr-1 inline-block h-2 w-4 rounded bg-brand-300" /> berikutnya
        </span>
        <span>
          <span className="mr-1 hidden h-3 w-0.5 bg-emerald-500 align-middle sm:inline-block" /> hari ini, {tgl(today, true)}
        </span>
      </p>
    </div>
  );
}
