import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { getFormasi, type Formasi } from "@/lib/formasi";

export const metadata: Metadata = {
  title: "Formasi CPNS 2026",
  description: "Daftar formasi CPNS 2026 dari portal resmi SSCASN BKN, diperbarui otomatis.",
};

const PER_PAGE = 20;
const SSCASN = "https://sscasn.bkn.go.id/daftar-formasi/";
const nf = new Intl.NumberFormat("id-ID");
const jt = (n: number) => (n / 1e6).toLocaleString("id-ID", { maximumFractionDigits: 2 });

export default function FormasiPage({ searchParams }: PageProps<"/formasi">) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
        <h1 className="text-2xl font-bold sm:text-3xl">Formasi CPNS 2026</h1>
        <p className="mt-2 max-w-2xl text-sm text-slate-600">
          Data diambil otomatis dari portal resmi{" "}
          <a href={SSCASN} target="_blank" rel="noopener" className="font-medium text-brand-600 hover:underline">
            SSCASN BKN
          </a>{" "}
          dan diperbarui tiap 30 menit. Pendaftaran hanya melalui sscasn.bkn.go.id.
        </p>
        <Suspense fallback={<div className="mt-6 h-96 animate-pulse rounded-2xl bg-white" />}>
          <List searchParams={searchParams} />
        </Suspense>
      </main>
      <SiteFooter />
    </>
  );
}

function one(v: string | string[] | undefined) {
  return (Array.isArray(v) ? v[0] : v)?.trim() ?? "";
}

async function List({ searchParams }: { searchParams: PageProps<"/formasi">["searchParams"] }) {
  const sp = await searchParams;
  const q = one(sp.q).toLowerCase();
  const instansi = one(sp.instansi);
  const jenis = one(sp.jenis);
  const page = Math.max(1, Number.parseInt(one(sp.page)) || 1);

  let all: Formasi[];
  let fetchedAt: Date;
  try {
    ({ data: all, fetchedAt } = await getFormasi());
  } catch {
    return (
      <p className="mt-6 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
        Data formasi sedang tidak bisa dimuat. Coba lagi nanti atau buka langsung{" "}
        <a href={SSCASN} className="font-semibold underline">
          SSCASN BKN
        </a>
        .
      </p>
    );
  }

  const instansiList = [...new Set(all.map((f) => f.instansi))].sort();
  const jenisList = [...new Set(all.map((f) => f.jenisFormasi))].sort();
  const rows = all.filter(
    (f) =>
      (!instansi || f.instansi === instansi) &&
      (!jenis || f.jenisFormasi === jenis) &&
      (!q || `${f.jabatan} ${f.jurusan} ${f.lokasi} ${f.pendidikan}`.toLowerCase().includes(q)),
  );
  const pages = Math.max(1, Math.ceil(rows.length / PER_PAGE));
  const shown = rows.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const href = (p: number) => `/formasi?${new URLSearchParams({ q: one(sp.q), instansi, jenis, page: String(p) })}`;

  const select = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";
  return (
    <>
      <dl className="mt-6 grid grid-cols-3 gap-3 text-center">
        {[
          ["Formasi", all.length],
          ["Total kebutuhan", all.reduce((n, f) => n + f.jumlah, 0)],
          ["Instansi", instansiList.length],
        ].map(([label, n]) => (
          <div key={label} className="flex flex-col-reverse rounded-2xl border border-slate-200 bg-white p-4">
            <dt className="text-xs text-slate-500">{label}</dt>
            <dd className="text-xl font-extrabold text-brand-700 sm:text-2xl">{nf.format(n as number)}</dd>
          </div>
        ))}
      </dl>

      <form action="/formasi" className="mt-6 grid gap-3 sm:grid-cols-[1fr_auto_auto_auto]">
        <label className="sr-only" htmlFor="q">
          Cari
        </label>
        <input
          id="q"
          name="q"
          defaultValue={one(sp.q)}
          placeholder="Cari jabatan, jurusan, atau lokasi"
          className={select}
        />
        <label className="sr-only" htmlFor="instansi">
          Instansi
        </label>
        <select id="instansi" name="instansi" defaultValue={instansi} className={select}>
          <option value="">Semua instansi</option>
          {instansiList.map((i) => (
            <option key={i}>{i}</option>
          ))}
        </select>
        <label className="sr-only" htmlFor="jenis">
          Jenis formasi
        </label>
        <select id="jenis" name="jenis" defaultValue={jenis} className={select}>
          <option value="">Semua jenis</option>
          {jenisList.map((j) => (
            <option key={j}>{j}</option>
          ))}
        </select>
        <button className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700">
          Cari
        </button>
      </form>

      <p className="mt-4 text-xs text-slate-500">
        {nf.format(rows.length)} formasi ditemukan · diperbarui{" "}
        {fetchedAt.toLocaleString("id-ID", {
          timeZone: "Asia/Jakarta",
          dateStyle: "medium",
          timeStyle: "short",
        })}{" "}
        WIB
      </p>

      <ul className="mt-3 space-y-3">
        {shown.map((f) => (
          <li key={f.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="font-semibold">{f.jabatan}</h2>
                <p className="text-sm text-brand-700">{f.instansi}</p>
                <p className="mt-1 text-xs text-slate-500">{f.lokasi}</p>
              </div>
              <div className="shrink-0 text-right">
                <p className="text-xl font-extrabold text-brand-700">{nf.format(f.jumlah)}</p>
                <p className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase">kebutuhan</p>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-2 text-xs">
              <span className="rounded-full bg-brand-50 px-2 py-0.5 text-brand-800">{f.jenisFormasi}</span>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-700">{f.pendidikan}</span>
              {f.usiaMin != null && f.usiaMax != null && (
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-700">
                  Usia {f.usiaMin}–{f.usiaMax} th
                </span>
              )}
              {f.gajiMin != null && f.gajiMax != null && (
                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-800">
                  Gaji {jt(f.gajiMin)}–{jt(f.gajiMax)} jt
                </span>
              )}
            </div>
            {f.jurusan && (
              <details className="mt-2 text-xs text-slate-600">
                <summary className="cursor-pointer font-medium">Jurusan ({f.jurusan.split(" | ").length})</summary>
                <p className="mt-1">{f.jurusan.split(" | ").join(", ")}</p>
              </details>
            )}
          </li>
        ))}
      </ul>
      {shown.length === 0 && <p className="mt-6 text-sm text-slate-500">Tidak ada formasi yang cocok.</p>}

      {pages > 1 && (
        <nav aria-label="Halaman" className="mt-6 flex items-center justify-between text-sm">
          {page > 1 ? (
            <Link
              href={href(page - 1)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 hover:bg-slate-50"
            >
              ← Sebelumnya
            </Link>
          ) : (
            <span />
          )}
          <span className="text-slate-500">
            Halaman {Math.min(page, pages)} dari {nf.format(pages)}
          </span>
          {page < pages ? (
            <Link
              href={href(page + 1)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 hover:bg-slate-50"
            >
              Berikutnya →
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </>
  );
}
