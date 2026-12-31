// Mode maintenance situs, dipakai proxy.ts. Berakhir sendiri pada waktu di bawah.
// Tanpa mengubah kode: isi env MAINTENANCE_UNTIL lalu mulai ulang aplikasi ("off" = selesai sekarang,
// atau waktu lain, mis. 2027-01-02T00:00:00+07:00).
const UNTIL = "2027-01-01T00:00:00+07:00"; // akhir 31 Desember 2026 WIB

const ID = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
/** Tetap terbuka: admin & login, ujian yang sudah berjalan beserta hasilnya, status pembayaran, dan file mesin pencari. */
const OPEN = new RegExp(
  `^/(?:(?:admin|login|mfa|auth|bayar|ujian/pratinjau)(?:/|$)|(?:ujian|hasil)/${ID}(?:/|$)|(?:robots\\.txt|sitemap\\.xml|BingSiteAuth\\.xml|google[a-z0-9]+\\.html)$)`,
  "i",
);

/** Waktu maintenance berakhir (ms) bila halaman ini harus ditutup, atau null. */
export function maintenanceEnd(pathname: string, now = Date.now(), until = process.env.MAINTENANCE_UNTIL || UNTIL): number | null {
  const end = Date.parse(until);
  return now < end && !OPEN.test(pathname) ? end : null;
}

export function maintenanceResponse(end: number): Response {
  const back = new Intl.DateTimeFormat("id-ID", { dateStyle: "full", timeZone: "Asia/Jakarta" }).format(end);
  return new Response(
    `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sedang Maintenance | AyoASN</title>
<style>
  * { box-sizing: border-box; margin: 0; }
  body { min-height: 100vh; display: grid; place-items: center; padding: 24px; color: #0f172a;
    background: linear-gradient(#eef4fd, #f8fafc); font-family: "Plus Jakarta Sans", system-ui, -apple-system, "Segoe UI", sans-serif; }
  main { width: 100%; max-width: 440px; padding: 40px 28px; text-align: center; background: #fff;
    border: 1px solid #e2e8f0; border-radius: 20px; box-shadow: 0 1px 3px rgb(15 23 42 / .08); }
  img { width: 88px; height: 88px; border-radius: 20px; }
  h1 { margin-top: 24px; font-size: 24px; line-height: 1.3; }
  p { margin-top: 12px; font-size: 16px; line-height: 1.6; color: #475569; }
  strong { color: #1f4fa6; }
  a { display: inline-block; margin-top: 28px; padding: 12px 24px; border-radius: 12px; background: #1f4fa6;
    color: #fff; font-weight: 600; text-decoration: none; }
</style>
</head>
<body>
<main>
  <img src="/pwa/icon-192.png" alt="AyoASN">
  <h1>AyoASN sedang maintenance</h1>
  <p>Hari ini kami sedang memperbarui AyoASN, jadi situs belum bisa dibuka untuk sementara.</p>
  <p>Silakan kembali <strong>${back}</strong>. Akun, paket, dan riwayat tryout kamu tetap aman.</p>
  <a href="">Coba lagi</a>
</main>
</body>
</html>`,
    {
      status: 503, // sementara: mesin pencari tidak menghapus halaman dari hasil pencarian
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "Retry-After": new Date(end).toUTCString(),
      },
    },
  );
}
