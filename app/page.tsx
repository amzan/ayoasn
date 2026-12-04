import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { createClient } from "@/lib/supabase/server";

const FEATURES = [
  { title: "Seperti CAT sungguhan", body: "Timer dari server, panel nomor soal, tanda ragu-ragu, dan simpan otomatis setiap jawaban." },
  { title: "Penilaian resmi", body: "Skor TWK, TIU, dan TKP (bobot 1–5) dihitung otomatis dengan ambang batas per subtes." },
  { title: "Pembahasan lengkap", body: "Lihat kunci, bobot TKP, dan penjelasan setiap soal setelah tryout selesai." },
  { title: "Peringkat peserta", body: "Bandingkan skor terbaikmu dengan peserta lain pada paket yang sama." },
];

const STEPS = [
  { title: "Masuk dengan Google", body: "Satu klik, tanpa formulir pendaftaran." },
  { title: "Kerjakan tryout", body: "110 soal dalam 100 menit. Jawaban tersimpan otomatis walau koneksi putus sebentar." },
  { title: "Pelajari hasilnya", body: "Cek skor per subtes, pembahasan, dan posisimu di peringkat." },
];

const FAQ = [
  {
    q: "Apakah AyoASN gratis?",
    a: "Ya, paket bertanda Gratis bisa dikerjakan siapa saja setelah masuk. Paket Premium diaktifkan oleh admin.",
  },
  {
    q: "Apa bedanya dengan ujian SKD resmi?",
    a: "Format, jumlah soal, durasi, dan cara penilaiannya mengikuti SKD. Namun AyoASN adalah platform latihan mandiri, tidak berafiliasi dengan BKN, dan tidak menjamin kelulusan.",
  },
  {
    q: "Bagaimana jika koneksi internet terputus?",
    a: "Jawaban disimpan ke server setiap kali kamu memilih opsi, dan yang tertunda dikirim ulang saat koneksi pulih. Waktu tetap berjalan sesuai jam server.",
  },
  {
    q: "Berapa ambang batas kelulusannya?",
    a: "Mengikuti pengaturan setiap paket. Untuk CPNS umumnya TWK 65, TIU 80, dan TKP 166; kamu harus memenuhi ketiganya.",
  },
  {
    q: "Bolehkah mengerjakan satu paket berkali-kali?",
    a: "Boleh. Setiap percobaan tercatat di riwayat dashboard, dan peringkat memakai skor terbaikmu.",
  },
];

export default function HomePage() {
  return (
    <>
      <SiteHeader />
      <main className="flex-1">
        <section className="relative overflow-hidden bg-linear-to-br from-brand-950 via-brand-700 to-brand-400 text-white">
          <div
            aria-hidden
            className="pointer-events-none absolute -right-24 top-1/2 size-[36rem] -translate-y-1/2 rounded-full bg-brand-300/30 blur-3xl"
          />
          <div className="relative mx-auto grid max-w-6xl items-end gap-8 px-4 pt-16 sm:pt-24 lg:grid-cols-[1.15fr_1fr]">
            <div className="pb-4 lg:pb-24">
              <p className="mb-3 inline-block rounded-full bg-accent-400 px-3 py-1 text-xs font-bold text-brand-900">
                Simulasi CAT SKD
              </p>
              <h1 className="max-w-2xl text-3xl leading-tight font-extrabold sm:text-5xl">
                Latihan SKD seperti hari ujian, kapan saja dari HP-mu.
              </h1>
              <p className="mt-4 max-w-xl text-brand-100">
                110 soal TWK, TIU, dan TKP dalam 100 menit, dinilai otomatis dengan ambang batas resmi, lengkap
                dengan pembahasan dan peringkat.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link
                  href="/dashboard"
                  className="rounded-xl bg-accent-400 px-5 py-3 font-bold text-brand-900 shadow hover:bg-accent-300"
                >
                  Mulai Tryout Gratis
                </Link>
                <a href="#paket" className="rounded-xl border border-white/40 px-5 py-3 font-semibold hover:bg-white/10">
                  Lihat paket
                </a>
              </div>
            </div>
            <Image
              src="/images/hero-asn.png"
              alt="Dua ASN berseragam batik Korpri tersenyum"
              width={399}
              height={708}
              preload
              sizes="(min-width: 1024px) 400px, 70vw"
              className="mx-auto h-auto w-64 drop-shadow-[0_20px_40px_rgba(10,23,54,0.45)] sm:w-80 lg:w-[400px]"
            />
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-14">
          <h2 className="text-2xl font-bold">Kenapa AyoASN?</h2>
          <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map((f) => (
              <li key={f.title} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <h3 className="font-semibold">{f.title}</h3>
                <p className="mt-2 text-sm text-slate-600">{f.body}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="bg-white">
          <div className="mx-auto max-w-6xl px-4 py-14">
            <h2 className="text-2xl font-bold">Cara kerja</h2>
            <ol className="mt-6 grid gap-4 sm:grid-cols-3">
              {STEPS.map((s, i) => (
                <li key={s.title} className="flex gap-4">
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-600 font-bold text-white">
                    {i + 1}
                  </span>
                  <div>
                    <h3 className="font-semibold">{s.title}</h3>
                    <p className="mt-1 text-sm text-slate-600">{s.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="paket" className="mx-auto max-w-6xl scroll-mt-16 px-4 py-14">
          <h2 className="text-2xl font-bold">Paket tryout</h2>
          <Suspense fallback={<div className="mt-6 h-32 animate-pulse rounded-2xl bg-white" />}>
            <Packages />
          </Suspense>
        </section>

        <section className="bg-white">
          <div className="mx-auto max-w-3xl px-4 py-14">
            <h2 className="text-2xl font-bold">Pertanyaan umum</h2>
            <div className="mt-6 divide-y rounded-2xl border border-slate-200">
              {FAQ.map((f) => (
                <details key={f.q} className="group p-4">
                  <summary className="cursor-pointer font-semibold">{f.q}</summary>
                  <p className="mt-2 text-sm text-slate-600">{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}

async function Packages() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("packages")
    .select("id, title, description, is_premium, price, duration_minutes, package_sections(question_count)")
    .eq("is_published", true)
    .order("created_at", { ascending: false });
  const packages = (data ?? []) as {
    id: string;
    title: string;
    description: string | null;
    is_premium: boolean;
    price: number | null;
    duration_minutes: number;
    package_sections: { question_count: number }[];
  }[];

  if (packages.length === 0) return <p className="mt-6 text-sm text-slate-500">Paket segera hadir.</p>;

  return (
    <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {packages.map((p) => (
        <li key={p.id} className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <h3 className="font-semibold">{p.title}</h3>
            <span
              className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${
                p.is_premium ? "bg-accent-100 text-brand-900" : "bg-emerald-100 text-emerald-800"
              }`}
            >
              {p.is_premium ? (p.price ? `Premium · Rp${p.price.toLocaleString("id-ID")}` : "Premium") : "Gratis"}
            </span>
          </div>
          {p.description && <p className="mt-2 flex-1 text-sm text-slate-600">{p.description}</p>}
          <p className="mt-3 text-xs text-slate-500">
            {p.package_sections.reduce((n, s) => n + s.question_count, 0)} soal · {p.duration_minutes} menit
          </p>
          <div className="mt-4 flex gap-3 text-sm">
            <Link href="/dashboard" className="flex-1 rounded-lg bg-brand-600 py-2 text-center font-semibold text-white">
              Kerjakan
            </Link>
            <Link href={`/peringkat/${p.id}`} className="self-center font-medium text-brand-600 hover:underline">
              Peringkat
            </Link>
          </div>
        </li>
      ))}
    </ul>
  );
}
