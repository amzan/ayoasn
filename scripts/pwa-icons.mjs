// Ikon situs dari public/brand/mark.png (sosok kuning transparan) di atas latar biru brand:
// favicon (app/favicon.ico + app/icon.png) dan ikon PWA (public/pwa).
// Jalankan: node scripts/pwa-icons.mjs
import sharp from "sharp";
import { mkdirSync, writeFileSync } from "node:fs";

const BG = "#1f4fa6"; // brand-600
const SRC = "public/brand/mark.png";
const out = "public/pwa";
mkdirSync(out, { recursive: true });

/** PNG persegi `size` px; sosok mengisi `scale` bagian (maskable: ≤ 0,8 agar aman dipotong lingkaran).
 *  `radius` (0–0,5 dari sisi) membulatkan sudut latar; sudut di luarnya transparan. */
async function render(size, scale, radius = 0) {
  const inner = Math.round(size * scale);
  // trim: buang margin transparan agar sosok sebesar mungkin, lalu muat di kotak `inner`.
  const logo = await sharp(SRC)
    .trim()
    .resize(inner, inner, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .toBuffer();
  const r = Math.round(size * radius);
  const bg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${r}" fill="${BG}"/></svg>`,
  );
  return sharp(bg).composite([{ input: logo, gravity: "center" }]).png().toBuffer();
}

/** File .ico berisi beberapa PNG (didukung semua browser modern). */
function ico(pngs) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(1, 2); // tipe: ikon
  header.writeUInt16LE(pngs.length, 4);
  let offset = 6 + 16 * pngs.length;
  const entries = pngs.map(({ size, data }) => {
    const e = Buffer.alloc(16);
    e.writeUInt8(size >= 256 ? 0 : size, 0);
    e.writeUInt8(size >= 256 ? 0 : size, 1);
    e.writeUInt16LE(1, 4); // color planes
    e.writeUInt16LE(32, 6); // bit per piksel
    e.writeUInt32LE(data.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += data.length;
    return e;
  });
  return Buffer.concat([header, ...entries, ...pngs.map((p) => p.data)]);
}

// Favicon: sosok hampir penuh agar tetap terbaca di 16 px; sudut membulat.
const favSizes = [16, 32, 48];
const favs = await Promise.all(favSizes.map(async (size) => ({ size, data: await render(size, 0.86, 0.2) })));
writeFileSync("app/favicon.ico", ico(favs));
writeFileSync("app/icon.png", await render(512, 0.8, 0.2));

writeFileSync(`${out}/icon-192.png`, await render(192, 0.9));
writeFileSync(`${out}/icon-512.png`, await render(512, 0.9));
writeFileSync(`${out}/maskable-512.png`, await render(512, 0.7));
writeFileSync(`${out}/apple-touch-icon.png`, await render(180, 0.85));
console.log("Favicon dibuat di app/, ikon PWA di", out);
