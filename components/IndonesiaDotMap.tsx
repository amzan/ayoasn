import type { CSSProperties } from "react";

type Point = readonly [number, number];

const LON_MIN = 95.0;
const LON_MAX = 141.5;
const LAT_MAX = 6.0;
const LAT_MIN = -10.5;
const STEP = 0.55;

const VIEW_W = 850;
const VIEW_H = 310;
const PAD_X = 14;
const PAD_Y = 12;

const ISLAND_POLYGONS: readonly (readonly Point[])[] = [
  // Sumatra
  [
    [95.3, 5.5], [97.5, 5.0], [99.8, 3.6], [101.5, 1.8], [103.5, 0.5],
    [104.5, -1.2], [105.8, -3.2], [105.9, -5.8], [104.4, -5.9], [102.5, -4.2],
    [100.5, -1.5], [98.5, 1.2], [96.2, 3.8],
  ],
  // Bangka & Belitung
  [[105.3, -1.6], [106.8, -1.8], [106.9, -3.0], [105.5, -2.9]],
  [[107.5, -2.6], [108.3, -2.6], [108.2, -3.3], [107.5, -3.2]],
  // Jawa & Madura
  [
    [105.4, -6.1], [107.0, -6.0], [109.5, -6.8], [112.5, -6.9], [114.5, -7.7],
    [114.4, -8.6], [111.5, -8.2], [108.0, -7.7], [105.8, -7.0],
  ],
  [[112.7, -6.9], [114.1, -6.9], [114.1, -7.2], [112.7, -7.2]],
  // Bali, Lombok, Sumbawa, Flores, Sumba, Timor
  [[114.5, -8.1], [115.6, -8.2], [115.5, -8.8], [114.6, -8.6]],
  [[116.0, -8.3], [116.8, -8.3], [116.7, -8.9], [116.0, -8.8]],
  [[117.0, -8.4], [119.1, -8.4], [119.0, -9.0], [117.0, -8.9]],
  [[119.8, -8.4], [122.9, -8.2], [122.8, -8.8], [119.9, -8.8]],
  [[119.0, -9.4], [120.7, -9.5], [120.6, -10.2], [119.1, -10.0]],
  [[123.5, -9.6], [125.2, -9.0], [125.0, -9.8], [123.5, -10.2]],
  // Kalimantan
  [
    [109.0, 1.5], [111.5, 1.2], [114.5, 2.0], [117.8, 4.2], [118.9, 1.2],
    [117.6, -1.5], [116.2, -3.6], [114.5, -3.5], [111.8, -3.3], [110.0, -2.8],
    [108.9, -0.8],
  ],
  // Sulawesi
  [
    [119.0, 1.2], [122.0, 1.0], [125.2, 1.6], [124.5, 0.4], [121.5, 0.4],
    [121.2, -1.2], [123.5, -1.0], [122.8, -2.8], [122.9, -4.6], [121.5, -4.8],
    [121.0, -2.8], [120.2, -3.2], [120.3, -5.4], [119.3, -5.5], [119.5, -3.2],
    [118.8, -2.0],
  ],
  // Halmahera, Seram, Buru
  [[127.4, 1.8], [128.7, 1.4], [128.5, 0.2], [128.9, -0.6], [127.5, -0.5], [127.4, 0.8]],
  [[127.9, -2.8], [130.8, -3.0], [130.7, -3.8], [127.9, -3.5]],
  [[126.0, -3.1], [127.2, -3.1], [127.1, -3.8], [126.0, -3.7]],
  // Papua
  [
    [130.8, -0.8], [134.1, -0.8], [134.4, -2.5], [136.0, -2.2], [138.8, -1.8],
    [141.0, -2.6], [141.0, -8.6], [138.2, -8.3], [136.5, -5.2], [134.0, -4.0],
    [132.2, -3.2], [131.0, -2.0],
  ],
];

const TWINKLE_HUBS: readonly { lon: number; lat: number; delay: string; duration: string; gold?: boolean }[] = [
  { lon: 95.6, lat: 5.2, delay: "0.1s", duration: "2.8s", gold: true },   // Banda Aceh
  { lon: 98.7, lat: 3.5, delay: "1.1s", duration: "3.4s" },               // Medan
  { lon: 100.4, lat: -0.9, delay: "0.5s", duration: "3.1s" },             // Padang
  { lon: 104.7, lat: -2.9, delay: "1.9s", duration: "2.9s", gold: true }, // Palembang
  { lon: 106.8, lat: -6.2, delay: "0.3s", duration: "2.5s", gold: true }, // Jakarta
  { lon: 110.4, lat: -7.1, delay: "1.4s", duration: "3.6s" },             // Semarang
  { lon: 112.7, lat: -7.3, delay: "0.8s", duration: "2.7s", gold: true }, // Surabaya
  { lon: 115.2, lat: -8.5, delay: "2.1s", duration: "3.2s" },             // Denpasar
  { lon: 109.3, lat: -0.1, delay: "1.6s", duration: "3.5s" },             // Pontianak
  { lon: 116.8, lat: -1.2, delay: "0.7s", duration: "2.8s", gold: true }, // Balikpapan / IKN
  { lon: 119.4, lat: -5.1, delay: "1.3s", duration: "3.0s", gold: true }, // Makassar
  { lon: 124.8, lat: 1.4, delay: "2.4s", duration: "3.3s" },              // Manado
  { lon: 128.2, lat: -3.5, delay: "0.9s", duration: "3.7s" },             // Ambon
  { lon: 134.1, lat: -1.2, delay: "1.8s", duration: "2.9s" },             // Manokwari
  { lon: 140.5, lat: -2.6, delay: "0.4s", duration: "2.6s", gold: true }, // Jayapura
  { lon: 140.4, lat: -8.2, delay: "2.0s", duration: "3.4s" },             // Merauke
];

function pointInPolygon(x: number, y: number, poly: readonly Point[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function project(lon: number, lat: number) {
  const x = PAD_X + ((lon - LON_MIN) / (LON_MAX - LON_MIN)) * (VIEW_W - PAD_X * 2);
  const y = PAD_Y + ((LAT_MAX - lat) / (LAT_MAX - LAT_MIN)) * (VIEW_H - PAD_Y * 2);
  return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) };
}

const DOT_PIXELS = (() => {
  const dots: { x: number; y: number }[] = [];
  for (let lat = LAT_MAX; lat >= LAT_MIN; lat -= STEP) {
    for (let lon = LON_MIN; lon <= LON_MAX; lon += STEP) {
      if (ISLAND_POLYGONS.some((poly) => pointInPolygon(lon, lat, poly))) {
        dots.push(project(lon, lat));
      }
    }
  }
  return dots;
})();

const STAR_POINTS = TWINKLE_HUBS.map((h) => ({
  ...project(h.lon, h.lat),
  delay: h.delay,
  duration: h.duration,
  gold: Boolean(h.gold),
}));

/** Peta kepulauan Indonesia bergaya dot-pixel dengan animasi bintang kelap-kelip di latar Hero. */
export function IndonesiaDotMap() {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 overflow-hidden select-none [mask-image:radial-gradient(ellipse_85%_80%_at_55%_50%,black_55%,transparent_100%)]"
    >
      <svg
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        preserveAspectRatio="xMidYMid slice"
        className="h-full w-full opacity-45 sm:opacity-55"
      >
        {/* Pixel dots membentuk pulau-pulau Indonesia */}
        <g className="fill-brand-200/55">
          {DOT_PIXELS.map((d, i) => (
            <rect key={i} x={d.x - 1.8} y={d.y - 1.8} width={3.6} height={3.6} rx={0.9} />
          ))}
        </g>

        {/* Titik daerah kelap-kelip seperti bintang */}
        <g>
          {STAR_POINTS.map((s, i) => {
            const style = {
              "--twinkle-delay": s.delay,
              "--twinkle-duration": s.duration,
            } as CSSProperties;
            return (
              <g key={i} className="animate-twinkle" style={style}>
                <circle
                  cx={s.x}
                  cy={s.y}
                  r={7}
                  className={s.gold ? "fill-accent-400/35" : "fill-white/30"}
                />
                <rect
                  x={s.x - 2.3}
                  y={s.y - 2.3}
                  width={4.6}
                  height={4.6}
                  rx={1.1}
                  className={s.gold ? "fill-accent-300" : "fill-white"}
                />
              </g>
            );
          })}
        </g>
      </svg>
    </div>
  );
}
