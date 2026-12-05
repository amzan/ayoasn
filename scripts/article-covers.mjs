// Buat gambar sampul artikel (public/images/artikel/<slug>.jpg, 1200x630) bergaya hero beranda.
// Jalankan: node scripts/article-covers.mjs <folder berisi pjs-800.ttf & pjs-500.ttf>
// Font Plus Jakarta Sans statis: https://cdn.jsdelivr.net/fontsource/fonts/plus-jakarta-sans@latest/latin-{800,500}-normal.ttf
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement as h } from "react";
import { ImageResponse } from "next/og.js";
import sharp from "sharp";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const fontDir = process.argv[2];
if (!fontDir) throw new Error("Berikan folder font sebagai argumen.");

// big: teks dekoratif besar di kanan; from/to: warna gradien.
const COVERS = [
  { slug: "cara-menghitung-nilai-skd-cpns-2026", chip: "Penilaian SKD", title: "Cara Menghitung Nilai SKD & Ambang Batasnya", big: "550", note: "nilai maksimal", from: "#0a1736", to: "#2f6fd0" },
  { slug: "jadwal-seleksi-cpns-2026", chip: "Info CPNS 2026", title: "Jadwal Seleksi CPNS 2026 dari Pendaftaran sampai NIP", big: "2026", note: "tahapan seleksi", from: "#0b2a3f", to: "#1f8fb8" },
  { slug: "strategi-menjawab-soal-tkp-skd", chip: "Strategi TKP", title: "Cara Memilih Jawaban TKP Bernilai 5", big: "TKP", note: "45 soal · min. 166", from: "#1d1446", to: "#6a4fd6" },
  { slug: "materi-twk-skd-cpns-2026", chip: "Materi TWK", title: "Materi TWK SKD CPNS 2026 dan Cara Belajarnya", big: "TWK", note: "30 soal · min. 65", from: "#3a0d16", to: "#c2414f" },
  { slug: "tips-mengerjakan-soal-tiu-skd", chip: "Tips TIU", title: "Tips Mengerjakan Soal TIU agar Lolos Ambang Batas", big: "TIU", note: "35 soal · min. 80", from: "#0c3326", to: "#1f9e6e" },
  { slug: "jadwal-belajar-skd-30-hari", chip: "Rencana Belajar", title: "Jadwal Belajar SKD 30 Hari sampai Siap Ujian", big: "30", note: "hari persiapan", from: "#0a1736", to: "#4f86d6" },
  { slug: "tips-ujian-cat-bkn-hari-h", chip: "Hari Ujian", title: "Tips Menghadapi Ujian CAT BKN agar Tidak Panik", big: "100'", note: "menit · 110 soal", from: "#3b2005", to: "#d4801c" },
  { slug: "cara-memilih-formasi-cpns-2026", chip: "Formasi CPNS", title: "Cara Memilih Formasi CPNS 2026 dengan Strategis", big: "3×", note: "kebutuhan formasi ke SKB", from: "#062f3a", to: "#12a0a8" },
  { slug: "kesalahan-umum-peserta-skd", chip: "Hindari Ini", title: "7 Kesalahan Umum Peserta SKD dan Solusinya", big: "7", note: "kesalahan umum", from: "#3a0a2c", to: "#c23d8c" },
  { slug: "perbedaan-cpns-dan-pppk", chip: "Seputar ASN", title: "Perbedaan CPNS dan PPPK yang Perlu Kamu Tahu", big: "VS", note: "CPNS · PPPK", from: "#141c33", to: "#4a5f9e" },
];

const logo = `data:image/svg+xml;base64,${readFileSync(join(root, "public/brand/logo-white.svg")).toString("base64")}`;
const fonts = [
  { name: "Jakarta", data: readFileSync(join(fontDir, "pjs-800.ttf")), weight: 800, style: "normal" },
  { name: "Jakarta", data: readFileSync(join(fontDir, "pjs-500.ttf")), weight: 500, style: "normal" },
];
const out = join(root, "public/images/artikel");
mkdirSync(out, { recursive: true });

for (const c of COVERS) {
  const image = new ImageResponse(
    h(
      "div",
      {
        style: {
          width: "100%",
          height: "100%",
          display: "flex",
          position: "relative",
          backgroundImage: `linear-gradient(135deg, ${c.from} 0%, ${c.to} 100%)`,
          color: "white",
          fontFamily: "Jakarta",
        },
      },
      h("div", {
        style: { position: "absolute", right: -80, top: -60, width: 560, height: 560, borderRadius: 9999, background: "rgba(255,255,255,0.10)" },
      }),
      h("div", {
        style: { position: "absolute", right: 140, bottom: -180, width: 360, height: 360, borderRadius: 9999, background: "rgba(255,255,255,0.07)" },
      }),
      h(
        "div",
        { style: { display: "flex", flexDirection: "column", padding: "60px 0 0 96px", width: 760 } },
        h("img", { src: logo, width: 160, height: 52 }),
        h(
          "div",
          {
            style: {
              display: "flex",
              marginTop: 56,
              alignSelf: "flex-start",
              background: "#ffd900",
              color: "#102451",
              fontSize: 24,
              fontWeight: 800,
              padding: "6px 20px",
              borderRadius: 9999,
            },
          },
          c.chip,
        ),
        h("div", { style: { marginTop: 22, fontSize: 56, fontWeight: 800, lineHeight: 1.12 } }, c.title),
      ),
      h(
        "div",
        { style: { position: "absolute", left: 96, bottom: 52, fontSize: 24, fontWeight: 500, color: "rgba(255,255,255,0.75)" } },
        "ayoasn.com/artikel",
      ),
      h(
        "div",
        { style: { position: "absolute", right: 80, top: 190, width: 340, display: "flex", flexDirection: "column", alignItems: "center" } },
        h("div", { style: { fontSize: c.big.length >= 4 ? 128 : 170, fontWeight: 800, lineHeight: 1, letterSpacing: -4 } }, c.big),
        h("div", { style: { marginTop: 14, fontSize: 26, fontWeight: 500, color: "rgba(255,255,255,0.85)" } }, c.note),
      ),
    ),
    { width: 1200, height: 630, fonts },
  );
  const jpg = await sharp(Buffer.from(await image.arrayBuffer())).jpeg({ quality: 82, mozjpeg: true }).toBuffer();
  writeFileSync(join(out, `${c.slug}.jpg`), jpg);
  console.log(`${c.slug}.jpg ${Math.round(jpg.length / 1024)} KB`);
}
