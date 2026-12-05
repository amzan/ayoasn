// Buat app/opengraph-image.jpg (preview link di WhatsApp/Telegram/dll.) dari tampilan hero beranda.
// JPEG statis dipilih karena WhatsApp sering tidak menampilkan gambar preview yang terlalu besar.
//
// Jalankan: node scripts/og-image.mjs <folder berisi pjs-800.ttf & pjs-500.ttf>
// Font Plus Jakarta Sans statis: https://cdn.jsdelivr.net/fontsource/fonts/plus-jakarta-sans@latest/latin-{800,500}-normal.ttf
import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement as h } from "react";
import { ImageResponse } from "next/og.js";
import sharp from "sharp";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const fontDir = process.argv[2];
if (!fontDir) throw new Error("Berikan folder font sebagai argumen.");

const dataUrl = (file, type) => `data:${type};base64,${readFileSync(join(root, file)).toString("base64")}`;
const photo = await sharp(join(root, "public/images/hero-asn-duo.png")).resize({ height: 640 }).png().toBuffer();

const image = new ImageResponse(
  h(
    "div",
    {
      style: {
        width: "100%",
        height: "100%",
        display: "flex",
        position: "relative",
        backgroundImage: "linear-gradient(135deg, #0a1736 0%, #1a3f86 50%, #4f86d6 100%)",
        color: "white",
        fontFamily: "Jakarta",
      },
    },
    h("div", {
      style: {
        position: "absolute",
        right: -120,
        top: 40,
        width: 620,
        height: 620,
        borderRadius: 9999,
        background: "rgba(132,174,230,0.35)",
        filter: "blur(60px)",
      },
    }),
    h(
      "div",
      { style: { display: "flex", flexDirection: "column", padding: "56px 0 0 64px", width: 690 } },
      h("img", { src: dataUrl("public/brand/logo-white.svg", "image/svg+xml"), width: 172, height: 56 }),
      h(
        "div",
        {
          style: {
            display: "flex",
            marginTop: 44,
            alignSelf: "flex-start",
            background: "#ffd900",
            color: "#102451",
            fontSize: 22,
            fontWeight: 800,
            padding: "6px 18px",
            borderRadius: 9999,
          },
        },
        "Simulasi CAT SKD",
      ),
      h(
        "div",
        { style: { marginTop: 20, fontSize: 56, fontWeight: 800, lineHeight: 1.12 } },
        "Latihan SKD seperti hari ujian, kapan saja dari HP-mu.",
      ),
      h(
        "div",
        { style: { marginTop: 22, fontSize: 25, fontWeight: 500, color: "#d9e6f8", lineHeight: 1.4 } },
        "TWK · TIU · TKP + pembahasan & peringkat",
      ),
    ),
    h("img", {
      src: `data:image/png;base64,${photo.toString("base64")}`,
      style: { position: "absolute", right: 0, bottom: -10, height: 640 },
    }),
  ),
  {
    width: 1200,
    height: 630,
    fonts: [
      { name: "Jakarta", data: readFileSync(join(fontDir, "pjs-800.ttf")), weight: 800, style: "normal" },
      { name: "Jakarta", data: readFileSync(join(fontDir, "pjs-500.ttf")), weight: 500, style: "normal" },
    ],
  },
);

const jpg = await sharp(Buffer.from(await image.arrayBuffer())).jpeg({ quality: 82, mozjpeg: true }).toBuffer();
writeFileSync(join(root, "app/opengraph-image.jpg"), jpg);
console.log(`app/opengraph-image.jpg ${Math.round(jpg.length / 1024)} KB`);
