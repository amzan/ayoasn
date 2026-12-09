// Ikon aplikasi PWA dari app/icon.png (sosok kuning transparan) di atas latar biru brand.
// Jalankan: node scripts/pwa-icons.mjs
import sharp from "sharp";
import { mkdirSync } from "node:fs";

const BG = "#1f4fa6"; // brand-600
const out = "public/pwa";
mkdirSync(out, { recursive: true });

/** Ikon persegi `size` px; sosok mengisi `scale` bagian (maskable: ≤ 0,8 agar aman dipotong lingkaran). */
async function icon(file, size, scale) {
  const inner = Math.round(size * scale);
  const logo = await sharp("app/icon.png").resize(inner, inner).toBuffer();
  await sharp({ create: { width: size, height: size, channels: 4, background: BG } })
    .composite([{ input: logo, gravity: "center" }])
    .png()
    .toFile(`${out}/${file}`);
}

await icon("icon-192.png", 192, 0.9);
await icon("icon-512.png", 512, 0.9);
await icon("maskable-512.png", 512, 0.7);
await icon("apple-touch-icon.png", 180, 0.85);
console.log("Ikon PWA dibuat di", out);
