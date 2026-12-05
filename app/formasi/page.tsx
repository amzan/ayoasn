import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { breadcrumb, JsonLd } from "@/components/JsonLd";
import { SITE_URL } from "@/lib/env";
import { pageMeta } from "@/lib/seo";
import { getFormasi, type Formasi } from "@/lib/formasi";
import { hariIni, Jadwal, JADWAL, sisaHari } from "./Jadwal";

export const metadata: Metadata = pageMeta(
  "/formasi",
  "Formasi & Jadwal CPNS 2026",
  "Daftar formasi CPNS 2026 dari portal resmi SSCASN BKN dan jadwal lengkap seleksinya.",
);

const STEP = 30;
const MAX = 990;
const SSCASN = "https://sscasn.bkn.go.id/daftar-formasi/";
const nf = new Intl.NumberFormat("id-ID");
const jt = (n: number) => (n / 1e6).toLocaleString("id-ID", { maximumFractionDigits: 1 });
const SORT = {
  terbanyak: { label: "Formasi terbanyak", fn: (a: Formasi, b: Formasi) => b.jumlah - a.jumlah },
  tersedikit: { label: "Formasi tersedikit", fn: (a: Formasi, b: Formasi) => a.jumlah - b.jumlah },
  gaji: { label: "Gaji tertinggi", fn: (a: Formasi, b: Formasi) => (b.gajiMax ?? 0) - (a.gajiMax ?? 0) },
  nama: { label: "Nama jabatan A–Z", fn: (a: Formasi, b: Formasi) => a.jabatan.localeCompare(b.jabatan, "id") },
};

type SP = PageProps<"/formasi">["searchParams"];

export default function FormasiPage({ searchParams }: PageProps<"/formasi">) {
  return (
    <>
      <SiteHeader />
      <JsonLd
        data={breadcrumb([
          { name: "Beranda", url: `${SITE_URL}/` },
          { name: "Formasi & Jadwal CPNS", url: `${SITE_URL}/formasi` },
        ])}
      />
      <main className="flex-1">
        <section className="bg-linear-to-br from-brand-950 via-brand-700 to-brand-400 text-white">
          <div className="mx-auto flex max-w-6xl flex-wrap items-end justify-between gap-6 px-4 py-10 sm:py-14">
            <div>
              <p className="flex items-center gap-2 text-xs font-semibold text-brand-100">
                <span className="size-2 rounded-full bg-emerald-400" /> Diperbarui otomatis dari SSCASN BKN
              </p>
              <h1 className="mt-2 text-3xl font-extrabold sm:text-4xl">
                Formasi <span className="text-accent-400">CPNS 2026</span>
              </h1>
              <p className="mt-2 max-w-md text-sm text-brand-100">
                Cari formasi sesuai jurusan dan lokasimu, lalu pantau jadwal seleksinya.
              </p>
            </div>
            <Suspense fallback={<div className="h-20 w-full max-w-xl animate-pulse rounded-2xl bg-white/10" />}>
              <HeroStats />
            </Suspense>
          </div>
        </section>

        <div className="mx-auto max-w-6xl px-4 py-8">
          <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-white" />}>
            <List searchParams={searchParams} />
          </Suspense>

          <section id="jadwal" className="mt-16 scroll-mt-20">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <h2 className="text-2xl font-bold">Jadwal seleksi</h2>
                <p className="text-sm text-slate-600">
                  Sesuai Surat Kepala BKN No. 7758/B-KS.04.01/SD/K/2026, 24 November 2026
                </p>
              </div>
              <a
                href="https://sscasn.bkn.go.id"
                target="_blank"
                rel="noopener"
                className="text-sm font-semibold text-brand-600 hover:underline"
              >
                Pengumuman resmi di SSCASN →
              </a>
            </div>
            <Suspense fallback={<div className="mt-6 h-96 animate-pulse rounded-2xl bg-white" />}>
              <Jadwal />
            </Suspense>
          </section>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}

async function HeroStats() {
  const [{ data }, today] = await Promise.all([getFormasi().catch(() => ({ data: [] as Formasi[] })), hariIni()]);
  const daftar = JADWAL.find((j) => j.tahap === "Pendaftaran SSCASN")!;
  const skd = JADWAL.find((j) => j.tahap === "Pelaksanaan SKD")!;
  const tutup = sisaHari(today, daftar.akhir);
  const keSkd = sisaHari(today, skd.mulai);
  const stats: [string, string, string][] = [
    [nf.format(data.reduce((n, f) => n + f.jumlah, 0)), "", "total kebutuhan"],
    [String(new Set(data.map((f) => f.instansi)).size), "", "instansi"],
    tutup >= 0 ? [String(tutup), " hari lagi", "pendaftaran tutup 21 Des"] : ["Tutup", "", "pendaftaran 21 Des 2026"],
    keSkd >= 0 ? [String(keSkd), " hari", "menuju SKD, 2 Feb 2027"] : ["SKD", "", "sudah dimulai"],
  ];
  return (
    <dl className="grid w-full grid-cols-2 gap-x-6 gap-y-4 sm:w-auto sm:grid-cols-4">
      {stats.map(([n, unit, label]) => (
        <div key={label} className="flex flex-col-reverse">
          <dt className="text-xs text-brand-100">{label}</dt>
          <dd className="text-2xl font-extrabold sm:text-3xl">
            {n}
            <span className="text-sm font-semibold">{unit}</span>
          </dd>
        </div>
      ))}
      <a
        href="#jadwal"
        className="col-span-2 justify-self-start rounded-full bg-white/15 px-3 py-1 text-xs font-semibold ring-1 ring-white/30 hover:bg-white/25 sm:col-span-4 sm:justify-self-end"
      >
        Lihat jadwal lengkap ↓
      </a>
    </dl>
  );
}

function one(v: string | string[] | undefined) {
  return (Array.isArray(v) ? v[0] : v)?.trim() ?? "";
}

async function List({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const f = {
    instansi: one(sp.instansi),
    jurusan: one(sp.jurusan),
    lokasi: one(sp.lokasi),
    jabatan: one(sp.jabatan),
    jenis: one(sp.jenis),
    urut: one(sp.urut) in SORT ? (one(sp.urut) as keyof typeof SORT) : "terbanyak",
  };
  const n = Math.min(MAX, Math.max(STEP, Number.parseInt(one(sp.n)) || STEP));

  let all: Formasi[];
  let fetchedAt: Date;
  try {
    ({ data: all, fetchedAt } = await getFormasi());
  } catch {
    return (
      <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
        Data formasi sedang tidak bisa dimuat. Coba lagi nanti atau buka langsung{" "}
        <a href={SSCASN} className="font-semibold underline">
          SSCASN BKN
        </a>
        .
      </p>
    );
  }

  const perInstansi = new Map<string, { logo: string; jumlah: number }>();
  for (const x of all) {
    const e = perInstansi.get(x.instansi) ?? { logo: x.logo, jumlah: 0 };
    e.jumlah += x.jumlah;
    perInstansi.set(x.instansi, e);
  }
  const instansiList = [...perInstansi].sort((a, b) => b[1].jumlah - a[1].jumlah);
  const jenisList = [...new Set(all.map((x) => x.jenisFormasi))].sort();
  const has = (text: string, q: string) => !q || text.toLowerCase().includes(q.toLowerCase());
  const rows = all
    .filter(
      (x) =>
        (!f.instansi || x.instansi === f.instansi) &&
        (!f.jenis || x.jenisFormasi === f.jenis) &&
        has(`${x.jurusan} ${x.pendidikan}`, f.jurusan) &&
        has(x.lokasi, f.lokasi) &&
        has(x.jabatan, f.jabatan),
    )
    .sort(SORT[f.urut].fn);
  const shown = rows.slice(0, n);
  const url = (p: Partial<Record<keyof typeof f | "n", string>>) => {
    const q = new URLSearchParams(
      Object.entries({ ...f, ...p }).filter(([k, v]) => v && !(k === "urut" && v === "terbanyak")),
    );
    return `/formasi?${q}`;
  };

  const input =
    "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal focus:border-brand-500 focus:ring-2 focus:ring-brand-200 focus:outline-none";
  const chip = "flex min-w-0 items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs transition";
  const total = all.reduce((s, x) => s + x.jumlah, 0);

  return (
    <>
      <nav aria-label="Instansi" className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        <Link
          href={url({ instansi: "" })}
          scroll={false}
          className={`${chip} ${!f.instansi ? "border-brand-900 bg-brand-900 text-white" : "border-slate-200 bg-white hover:border-brand-300"}`}
        >
          <span className="grid size-7 shrink-0 place-items-center rounded-full bg-white/15 text-sm">▦</span>
          <span className="flex-1 font-semibold">Semua instansi</span>
          <span className="tabular-nums opacity-70">{nf.format(total)}</span>
        </Link>
        {instansiList.map(([nama, { logo, jumlah }]) => {
          const active = f.instansi === nama;
          return (
            <Link
              key={nama}
              href={url({ instansi: active ? "" : nama })}
              scroll={false}
              aria-current={active || undefined}
              className={`${chip} ${active ? "border-brand-600 bg-brand-50 ring-2 ring-brand-200" : "border-slate-200 bg-white hover:border-brand-300"}`}
            >
              <Image src={logo} alt="" width={28} height={28} className="size-7 shrink-0 object-contain" />
              <span className="line-clamp-2 min-w-0 flex-1 leading-tight">{nama.split("/")[0]}</span>
              <span className="tabular-nums text-slate-400">{nf.format(jumlah)}</span>
            </Link>
          );
        })}
      </nav>

      <form
        action="/formasi"
        className="mt-6 grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-xs font-semibold text-slate-600 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_10rem_11rem_auto] lg:items-end"
      >
        {f.instansi && <input type="hidden" name="instansi" value={f.instansi} />}
        <label>
          Jurusan di ijazahmu
          <input name="jurusan" defaultValue={f.jurusan} placeholder="Misal: S-1 Akuntansi" className={input} />
        </label>
        <label>
          Lokasi penempatan
          <input name="lokasi" defaultValue={f.lokasi} placeholder="Misal: Surabaya" className={input} />
        </label>
        <label>
          Jabatan atau unit kerja
          <input name="jabatan" defaultValue={f.jabatan} placeholder="Misal: auditor" className={input} />
        </label>
        <label>
          Jenis formasi
          <select name="jenis" defaultValue={f.jenis} className={input}>
            <option value="">Semua</option>
            {jenisList.map((j) => (
              <option key={j}>{j}</option>
            ))}
          </select>
        </label>
        <label>
          Urutkan
          <select name="urut" defaultValue={f.urut} className={input}>
            {Object.entries(SORT).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </select>
        </label>
        <button className="rounded-lg bg-brand-600 px-5 py-2 text-sm font-semibold text-white hover:bg-brand-700">
          Cari
        </button>
      </form>

      <div className="mt-6 flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm text-slate-600">
          <strong className="text-lg text-slate-900">{nf.format(rows.reduce((s, x) => s + x.jumlah, 0))}</strong>{" "}
          kebutuhan dalam <strong>{nf.format(rows.length)}</strong> pilihan jabatan
          {f.instansi ? "" : `, ${perInstansi.size} instansi`}
        </p>
        <p className="text-xs text-slate-500">
          Diperbarui{" "}
          {fetchedAt.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" })} WIB
        </p>
      </div>

      <ul className="mt-3 space-y-2">
        {shown.map((x) => (
          <Row key={x.id} f={x} />
        ))}
      </ul>
      {rows.length === 0 && <p className="mt-6 text-sm text-slate-500">Tidak ada formasi yang cocok.</p>}

      {rows.length > shown.length && (
        <div className="mt-6 text-center">
          {n < MAX ? (
            <Link
              href={url({ n: String(n + STEP) })}
              scroll={false}
              className="inline-block rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold hover:bg-slate-50"
            >
              Tampilkan {STEP} berikutnya{" "}
              <span className="font-normal text-slate-500">(sisa {nf.format(rows.length - shown.length)})</span>
            </Link>
          ) : (
            <p className="text-sm text-slate-500">Persempit pencarian untuk melihat formasi lainnya.</p>
          )}
        </div>
      )}

      <p className="mt-6 text-xs text-slate-500">
        Sumber:{" "}
        <a href={SSCASN} target="_blank" rel="noopener" className="underline">
          SSCASN BKN
        </a>
        , diperbarui tiap 30 menit. Pastikan nama prodi di ijazahmu sama persis dengan yang tertulis di SSCASN sebelum
        mendaftar.
      </p>
    </>
  );
}

function Row({ f }: { f: Formasi }) {
  const unit = f.lokasi.split(" | ");
  const lokasi = (unit[0] === f.instansi ? unit.slice(1) : unit).join(" · ") || f.instansi;
  const jurusan = f.jurusan ? f.jurusan.split(" | ") : [];
  return (
    <li className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_5rem_minmax(0,1.3fr)]">
        <div className="flex min-w-0 gap-3">
          <Image src={f.logo} alt="" width={32} height={32} className="size-8 shrink-0 object-contain" />
          <div className="min-w-0">
            <h3 className="font-semibold text-brand-900">{f.jabatan}</h3>
            <p className="text-xs text-slate-500">{f.instansi.split("/")[0]}</p>
            {f.jenisFormasi !== "UMUM" && (
              <span className="mt-1 inline-block rounded bg-accent-100 px-1.5 py-0.5 text-[10px] font-bold text-brand-900">
                {f.jenisFormasi}
              </span>
            )}
          </div>
        </div>
        <p className="flex items-baseline gap-1 sm:block sm:text-center">
          <span className="text-xl font-extrabold text-brand-700">{nf.format(f.jumlah)}</span>
          <span className="text-[11px] text-slate-500 sm:block">formasi</span>
        </p>
        <p className="flex gap-1.5 text-xs text-slate-600">
          <span aria-hidden className="text-brand-400">
            ◉
          </span>
          {lokasi}
        </p>
      </div>
      <details className="group mt-3 border-t border-slate-100 pt-2 text-xs">
        <summary className="flex cursor-pointer list-none flex-wrap [&::-webkit-details-marker]:hidden items-center gap-x-6 gap-y-1 text-slate-500">
          <span>
            Pendidikan <span className="text-slate-800">{f.pendidikan.replaceAll(" | ", ", ")}</span>
          </span>
          {f.gajiMin != null && f.gajiMax != null && (
            <span>
              Gaji per bulan{" "}
              <span className="text-slate-800">
                Rp{jt(f.gajiMin)} s.d. {jt(f.gajiMax)} jt
              </span>
            </span>
          )}
          {f.usiaMin != null && f.usiaMax != null && (
            <span>
              Usia{" "}
              <span className="text-slate-800">
                {f.usiaMin}–{f.usiaMax} th
              </span>
            </span>
          )}
          <span className="ml-auto font-semibold text-brand-600">
            Rincian <span className="inline-block transition group-open:rotate-180">⌄</span>
          </span>
        </summary>
        <div className="mt-2 rounded-lg bg-slate-50 p-3 text-slate-700">
          <p>
            <strong>Jenis formasi:</strong> {f.jenisFormasi}
          </p>
          <p className="mt-1">
            <strong>Kualifikasi pendidikan ({jurusan.length || "-"}):</strong> {jurusan.join(", ") || "Lihat di SSCASN"}
          </p>
          <p className="mt-1">
            <strong>Unit kerja:</strong> {f.lokasi.replaceAll(" | ", " · ")}
          </p>
        </div>
      </details>
    </li>
  );
}
