import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { breadcrumb, JsonLd } from "@/components/JsonLd";
import { SITE_URL } from "@/lib/env";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta(
  "/kisi-kisi",
  "Kisi-kisi SKD CPNS 2026",
  "Kisi-kisi materi TWK, TIU, dan TKP SKD CPNS 2026 beserta ambang batas dan sistem penilaiannya.",
);

const SUBTES = [
  {
    id: "twk",
    kode: "TWK",
    nama: "Tes Wawasan Kebangsaan",
    soal: 30,
    min: 65,
    maks: 150,
    nilai: "Benar 5, salah atau kosong 0",
    intro: "Mengukur pemahaman dan sikap sebagai warga negara yang akan melayani publik.",
    materi: [
      {
        judul: "Nasionalisme",
        isi: "Pemahaman Pancasila sebagai ideologi, semangat kebangsaan, cinta tanah air, dan sikap menghargai keberagaman.",
      },
      {
        judul: "Integritas",
        isi: "Kejujuran, konsistensi antara ucapan dan tindakan, ketaatan pada aturan, serta sikap menolak korupsi dan gratifikasi.",
      },
      {
        judul: "Bela Negara",
        isi: "Kesadaran menjaga kedaulatan dari ancaman militer maupun nonmiliter, rela berkorban, dan sejarah perjuangan bangsa.",
      },
      {
        judul: "Empat Konsensus Kebangsaan",
        isi: "Pancasila, UUD NRI 1945, NKRI, dan Bhinneka Tunggal Ika: isi pasal, lembaga negara, dan sejarah perumusannya.",
      },
      {
        judul: "Bahasa Indonesia",
        isi: "Kedudukan bahasa negara, ejaan baku, kalimat efektif, ide pokok bacaan, dan penyusunan paragraf.",
      },
    ],
  },
  {
    id: "tiu",
    kode: "TIU",
    nama: "Tes Intelegensia Umum",
    soal: 35,
    min: 80,
    maks: 175,
    nilai: "Benar 5, salah atau kosong 0",
    intro: "Mengukur kemampuan bernalar dengan kata, angka, dan gambar.",
    materi: [
      { judul: "Kemampuan Verbal", poin: ["Silogisme", "Penalaran induktif", "Analitis"] },
      {
        judul: "Kemampuan Numerik",
        poin: ["Berhitung", "Deret angka", "Perbandingan kuantitatif", "Soal cerita"],
      },
      { judul: "Kemampuan Figural", poin: ["Serial", "Analogi", "Penalaran matriks"] },
    ],
  },
  {
    id: "tkp",
    kode: "TKP",
    nama: "Tes Karakteristik Pribadi",
    soal: 45,
    min: 166,
    maks: 225,
    nilai: "Setiap opsi bernilai 1–5, kosong 0",
    intro: "Mengukur sikap dan perilaku kerja. Tidak ada jawaban salah, tetapi ada jawaban yang paling tepat.",
    materi: [
      {
        judul: "Pelayanan Publik",
        isi: "Sikap ramah, cepat, dan adil saat melayani masyarakat, termasuk menangani keluhan tanpa membeda-bedakan.",
      },
      {
        judul: "Jejaring Kerja",
        isi: "Kemampuan membangun kerja sama dan menjaga hubungan baik dengan rekan, atasan, dan pihak lain.",
      },
      {
        judul: "Sosial Budaya",
        isi: "Kemampuan beradaptasi dan bekerja sama dengan orang dari latar belakang suku, agama, dan budaya yang berbeda.",
      },
      {
        judul: "Adaptasi terhadap Perkembangan TIK",
        isi: "Kemauan belajar dan memanfaatkan teknologi informasi untuk bekerja lebih efektif dan efisien.",
      },
      {
        judul: "Profesionalisme",
        isi: "Bekerja sesuai standar, bertanggung jawab, menyelesaikan tugas tepat waktu, dan terus meningkatkan kompetensi.",
      },
      {
        judul: "Anti Radikalisme",
        isi: "Sikap menolak paham kekerasan dan intoleransi, serta menjaga persatuan dalam kehidupan bermasyarakat.",
      },
    ],
  },
] satisfies {
  id: string;
  kode: string;
  nama: string;
  soal: number;
  min: number;
  maks: number;
  nilai: string;
  intro: string;
  materi: { judul: string; isi?: string; poin?: string[] }[];
}[];

const nomor = (i: number) => String(i + 1).padStart(2, "0");

export default function KisiKisiPage() {
  return (
    <>
      <SiteHeader />
      <JsonLd
        data={breadcrumb([
          { name: "Beranda", url: `${SITE_URL}/` },
          { name: "Kisi-kisi SKD", url: `${SITE_URL}/kisi-kisi` },
        ])}
      />
      <main className="flex-1">
        <section className="bg-linear-to-br from-brand-950 via-brand-700 to-brand-400 text-white">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:py-20">
            <p className="mb-3 inline-block rounded-full bg-accent-400 px-3 py-1 text-xs font-bold text-brand-900">
              KepmenPANRB 674/2026
            </p>
            <h1 className="max-w-2xl text-3xl leading-tight font-extrabold sm:text-5xl">Kisi-kisi SKD CPNS 2026</h1>
            <p className="mt-4 max-w-xl text-brand-100">
              Materi yang diujikan di Seleksi Kompetensi Dasar, ambang batas kelulusan, dan cara penilaiannya dalam satu
              halaman.
            </p>
            <dl className="mt-8 grid max-w-lg grid-cols-3 gap-3 text-center">
              {[
                ["Soal", "110"],
                ["Menit", "100"],
                ["Nilai maks.", "550"],
              ].map(([label, n]) => (
                <div key={label} className="flex flex-col-reverse rounded-2xl bg-white/10 p-4 ring-1 ring-white/20">
                  <dt className="text-xs text-brand-100">{label}</dt>
                  <dd className="text-2xl font-extrabold sm:text-3xl">{n}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <nav aria-label="Subtes" className="sticky top-14 z-20 border-b border-slate-200 bg-white/90 backdrop-blur">
          <div className="mx-auto flex max-w-6xl gap-2 overflow-x-auto px-4 py-3 text-sm font-semibold">
            {SUBTES.map((s) => (
              <a
                key={s.id}
                href={`#${s.id}`}
                className="shrink-0 rounded-full bg-brand-50 px-4 py-1.5 text-brand-700 hover:bg-brand-100"
              >
                {s.kode} · {s.nama.replace("Tes ", "")}
              </a>
            ))}
            <a href="#ambang-batas" className="shrink-0 rounded-full px-4 py-1.5 text-slate-600 hover:bg-slate-100">
              Ambang batas
            </a>
          </div>
        </nav>

        <div className="mx-auto max-w-6xl space-y-14 px-4 py-12">
          {SUBTES.map((s) => (
            <section key={s.id} id={s.id} className="scroll-mt-32">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-brand-600">
                    {s.kode} · {s.soal} soal · {s.materi.length} materi
                  </p>
                  <h2 className="text-2xl font-bold">{s.nama}</h2>
                  <p className="mt-1 max-w-2xl text-sm text-slate-600">{s.intro}</p>
                </div>
                <p className="rounded-full bg-accent-100 px-3 py-1 text-xs font-bold text-brand-900">
                  Minimal {s.min} dari {s.maks}
                </p>
              </div>
              <ol className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {s.materi.map((m, i) => (
                  <li key={m.judul} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <span className="text-sm font-extrabold text-brand-300">{nomor(i)}</span>
                    <h3 className="mt-1 font-semibold">{m.judul}</h3>
                    {"isi" in m && <p className="mt-2 text-sm text-slate-600">{m.isi}</p>}
                    {"poin" in m && (
                      <ul className="mt-2 space-y-1 text-sm text-slate-600">
                        {m.poin.map((p) => (
                          <li key={p} className="flex gap-2">
                            <span aria-hidden className="text-brand-400">
                              •
                            </span>
                            {p}
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ol>
            </section>
          ))}

          <section id="ambang-batas" className="scroll-mt-32">
            <h2 className="text-2xl font-bold">Ambang batas &amp; penilaian</h2>
            <p className="mt-1 max-w-2xl text-sm text-slate-600">
              Untuk formasi umum. Ketiga subtes harus lolos; nilai tinggi di satu subtes tidak menutup subtes lain.
              Formasi khusus (cum laude, disabilitas, putra/putri Papua, dan lainnya) memakai ketentuan tersendiri.
            </p>
            <div className="mt-6 overflow-x-auto rounded-2xl border border-slate-200 bg-white">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Subtes</th>
                    <th className="px-4 py-3 text-right">Soal</th>
                    <th className="px-4 py-3">Penilaian</th>
                    <th className="px-4 py-3 text-right">Nilai min.</th>
                    <th className="px-4 py-3 text-right">Maks.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {SUBTES.map((s) => (
                    <tr key={s.id}>
                      <td className="px-4 py-3 font-semibold">{s.kode}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{s.soal}</td>
                      <td className="px-4 py-3 text-slate-600">{s.nilai}</td>
                      <td className="px-4 py-3 text-right font-bold text-brand-700 tabular-nums">{s.min}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{s.maks}</td>
                    </tr>
                  ))}
                  <tr className="bg-slate-50 font-semibold">
                    <td className="px-4 py-3">Total</td>
                    <td className="px-4 py-3 text-right tabular-nums">110</td>
                    <td className="px-4 py-3 font-normal text-slate-600">100 menit, sistem CAT BKN</td>
                    <td className="px-4 py-3 text-right tabular-nums">311</td>
                    <td className="px-4 py-3 text-right tabular-nums">550</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-xs text-slate-500">
              Lolos ambang batas belum berarti lanjut ke SKB: yang dipanggil adalah peserta dengan peringkat terbaik,
              paling banyak tiga kali jumlah kebutuhan formasi. Cek dokumen resmi KemenPANRB dan pengumuman di
              sscasn.bkn.go.id untuk ketentuan lengkap.
            </p>
          </section>

          <section className="rounded-3xl bg-linear-to-br from-brand-800 to-brand-500 p-8 text-white sm:p-10">
            <h2 className="text-2xl font-bold">Sudah paham materinya?</h2>
            <p className="mt-2 max-w-xl text-brand-100">
              Uji dirimu dengan simulasi CAT 110 soal, lengkap dengan pembahasan dan peringkat.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link
                href="/dashboard"
                className="rounded-xl bg-accent-400 px-5 py-3 font-bold text-brand-900 shadow hover:bg-accent-300"
              >
                Mulai Tryout Gratis
              </Link>
              <Link
                href="/formasi"
                className="rounded-xl border border-white/40 px-5 py-3 font-semibold hover:bg-white/10"
              >
                Lihat formasi CPNS 2026
              </Link>
            </div>
          </section>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
