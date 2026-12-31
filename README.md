# AyoASN — Tryout Simulasi CAT SKD

Aplikasi web latihan SKD (CPNS & Sekolah Kedinasan): TWK, TIU, TKP dengan penilaian di server,
pembahasan, dan peringkat.

> AyoASN adalah platform latihan mandiri, tidak berafiliasi dengan BKN, dan tidak menjamin kelulusan.

**Stack:** Next.js 16 (App Router, Cache Components) · TypeScript · Tailwind CSS 4 · Supabase
(Postgres, Auth Google, RLS, Storage).

## Status pengerjaan

| Tahap | Isi | Status |
|---|---|---|
| (a) | Skema database, RLS, RPC ujian & penilaian, login Google | ✅ selesai |
| (b) | Admin bank soal, import Excel/CSV, kelola paket & pengguna, statistik | ✅ selesai |
| (c) | Halaman ujian CAT (timer server, autosave, panel nomor, ragu-ragu) | ✅ selesai |
| (d) | Hasil, pembahasan, leaderboard | ✅ selesai |
| (e) | Halaman publik, dashboard, 110 soal demo | ✅ selesai |

## Struktur

```
app/                     Halaman (App Router)
  auth/callback/         Tukar kode OAuth → sesi
  auth/signout/          Keluar (POST)
  login/  dashboard/
  hasil/[id]/            Skor & grafik per subtes; pembahasan/ (kunci, bobot TKP, penjelasan)
  peringkat/[id]/        Leaderboard publik per paket (nama disamarkan)
  admin/                 Panel admin (hanya role admin)
    _actions/            Server Actions (cek admin di setiap action)
    soal/ paket/ import/ kategori/ topik/ pengguna/
components/              Komponen UI (components/admin = komponen panel admin)
lib/
  admin/                 Validasi soal/paket (zod), parser & template import, query admin
  supabase/              Klien server, browser, dan proxy (refresh sesi)
  auth.ts                getSessionUser / requireUser / requireAdmin
  errors.ts              Kode error RPC → pesan Indonesia
  exam/types.ts          Tipe data RPC ujian
proxy.ts                 (pengganti middleware di Next 16) proteksi rute
supabase/
  migrations/            Skema, RLS, RPC, storage, cron
  seed.sql               Kategori, preset passing grade, sub-materi, paket demo + 110 soal demo orisinal
scripts/test-db.mjs      Uji database otomatis (PGlite, tanpa Docker)
scripts/test-import.mts  Uji parser import Excel/CSV & template
```

## Desain keamanan

- Tabel `questions`, `question_options`, `package_questions` **tidak bisa dibaca peserta** (RLS + revoke).
- Soal dikirim ke browser lewat RPC `get_attempt_questions` yang **tidak memuat** `is_correct`, `weight`,
  atau `explanation`.
- Peserta tidak bisa menulis langsung ke `attempts`/`attempt_answers`; semua lewat RPC:
  `start_attempt`, `save_answer`, `submit_attempt`.
- **Waktu dihitung dari server:** `deadline_at` ditetapkan saat mulai; `save_answer` menolak jawaban setelah
  deadline (toleransi 5 detik) dan otomatis menutup ujian. Percobaan kedaluwarsa juga ditutup saat dibuka
  ulang, dan oleh `pg_cron` setiap menit.
- Penilaian (`_finalize_attempt`) dihitung di database berdasarkan konfigurasi `package_sections`
  per paket (jumlah soal, passing grade, poin benar). LULUS hanya jika semua subtes memenuhi ambang batas.
- Kunci, bobot TKP, dan pembahasan baru keluar lewat `get_attempt_review` setelah ujian selesai.
- Leaderboard menyamarkan nama (mis. "Budi S.").
- **SQL injection:** semua query lewat PostgREST/RPC berparameter dan tidak ada SQL dinamis. `npm run test:db` gagal
  bila ada tabel tanpa RLS, fungsi baru yang terbuka untuk publik, hak `TRUNCATE` untuk peserta, atau SQL dinamis.
- Header keamanan (CSP, HSTS, anti-iframe) diatur di `next.config.ts`. Tag GTM dari domain baru harus ditambahkan ke CSP.
- Semua RPC admin memeriksa `is_admin()` di dalam fungsi; Server Action juga memeriksa peran admin sebelum memanggilnya.
- Admin wajib verifikasi dua langkah (TOTP): `is_admin()` hanya benar untuk sesi `aal2`, dan `/admin`
  mengarahkan ke `/mfa` sampai kode dari aplikasi authenticator dimasukkan.
- Soal/paket yang **pernah dikerjakan** peserta tidak bisa dihapus (cukup dinonaktifkan / dijadikan draf) agar
  riwayat dan pembahasan tetap utuh. Opsi soal diperbarui di tempat sehingga jawaban peserta tetap sah.
- Paket hanya bisa diterbitkan bila jumlah soal aktif tiap subtes sudah lengkap.

## Panel admin (`/admin`)

| Menu | Fungsi |
|---|---|
| Statistik | Pengguna, tryout selesai, tingkat kelulusan, tren 14 hari, rata-rata per paket, soal tersulit |
| Bank Soal | Cari/filter, tambah & ubah soal (kunci TWK/TIU atau bobot TKP 1–5), unggah gambar, nonaktifkan/hapus |
| Import | Unduh template `.xlsx`/`.csv` → unggah → pratinjau & daftar error per baris → simpan (semua atau tidak sama sekali), opsional langsung ke paket |
| Unduh & Ganti Bank Soal | `/admin/import/bank`: unduh semua soal + nama paket (`.xlsx`) → revisi → unggah untuk mengganti isi paket. Satu transaksi, pratinjau berupa simulasi penuh di database, soal lama diperbarui lewat `id_soal`, stok kurang hanya ditandai |
| Paket | Komposisi subtes, jumlah soal, ambang batas (preset CPNS 65/80/166 atau Kedinasan 65/80/156), durasi, acak soal/opsi, premium, terbit; atur soal (tambah, urutkan, lepas, isi otomatis acak). **Pratinjau**: lihat paket (termasuk draf) seperti layar ujian, timer diam dan jawaban tidak disimpan; kunci & pembahasan lewat tombol **Tampilkan kunci**. **Hapus semua soal**: kosongkan satu paket atau seluruh bank soal (wajib Hold; soal yang pernah dikerjakan dinonaktifkan, bukan dihapus) |
| Kategori / Sub-materi | CRUD pengelompokan paket dan materi soal |
| Pengguna & Akses | Cari pengguna, aktivasi/cabut paket premium (dengan tanggal berakhir opsional), jadikan/cabut admin |

Skor maksimal dihitung dari konfigurasi: TWK 30 × 5 = 150, TIU 35 × 5 = 175, TKP 45 × 5 = 225 (total 550).

Format import (lihat sheet *Petunjuk* di template; kolomnya sama dengan unduhan bank soal, `id_soal` dikosongkan): `paket, subtes, topik, soal, gambar, opsi_a … opsi_e, kunci, bobot_a … bobot_e, pembahasan, kesulitan, status, id_soal`.

## Menjalankan secara lokal

Prasyarat: Node.js 20+ dan akun [Supabase](https://supabase.com) (gratis).

### 1. Pasang dependensi

```bash
npm install
```

### 2. Buat project Supabase & terapkan migrasi

1. Buat project baru di Supabase Dashboard.
2. Hubungkan & dorong migrasi (beserta seed):

   ```bash
   npx supabase login
   npx supabase link --project-ref <project-ref>
   npx supabase db push --remote --include-seed
   ```

   Alternatif tanpa CLI: buka **SQL Editor**, jalankan isi file di `supabase/migrations/` secara berurutan,
   lalu `supabase/seed.sql`.

3. (Disarankan) Aktifkan ekstensi **pg_cron** di *Database → Extensions* sebelum `db push`, agar
   percobaan yang kedaluwarsa ditutup otomatis. Tanpa pg_cron aplikasi tetap aman (finalisasi lazy).

### 3. Aktifkan login Google

1. Di [Google Cloud Console](https://console.cloud.google.com/apis/credentials) buat **OAuth Client ID**
   (tipe *Web application*).
   - *Authorized JavaScript origins:* `http://localhost:3000` (dan domain produksi)
   - *Authorized redirect URIs:* `https://<project-ref>.supabase.co/auth/v1/callback`
2. Di Supabase Dashboard → **Authentication → Sign In / Providers → Google**: aktifkan, isi Client ID & Secret.
3. Di **Authentication → URL Configuration**:
   - *Site URL:* `http://localhost:3000` (ganti ke domain produksi saat deploy)
   - *Redirect URLs:* `http://localhost:3000/auth/callback` dan `https://<domain-anda>/auth/callback`
4. Login email & password memakai provider **Email** (aktif bawaan). Tautan konfirmasi pendaftaran
   kembali ke `/auth/callback` yang sama. SMTP bawaan Supabase sangat terbatas, jadi pasang
   **Custom SMTP** (Authentication → Emails) sebelum produksi.
5. CAPTCHA (Cloudflare Turnstile) untuk masuk, daftar, dan lupa password:
   1. Di [Cloudflare → Turnstile](https://dash.cloudflare.com/?to=/:account/turnstile) tambahkan widget
      (mode *Managed*), dengan hostname `localhost` dan domain produksi.
   2. Isi *Secret Key* di Supabase → **Authentication → Attack Protection → Enable CAPTCHA protection**
      (provider Turnstile).
   3. Isi *Site Key* di `NEXT_PUBLIC_TURNSTILE_SITE_KEY`. Jika CAPTCHA aktif di Supabase tetapi variabel
      ini kosong, semua login email akan ditolak. Login Google tidak memakai CAPTCHA.

### 4. Variabel lingkungan

```bash
cp .env.example .env.local
```

Isi `NEXT_PUBLIC_SUPABASE_URL` dan `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` dari
*Project Settings → API Keys*.

### 5. Jalankan

```bash
npm run dev
```

Buka http://localhost:3000, masuk dengan Google.

### 6. Jadikan akun Anda admin

Setelah login pertama kali, jalankan di SQL Editor:

```sql
update public.profiles set role = 'admin'
where id = (select id from auth.users where email = 'email-anda@gmail.com');
```

Saat membuka `/admin`, Anda diminta memindai kode QR dengan aplikasi authenticator (Google Authenticator,
Authy, dsb.), lalu memasukkan kode 6 digitnya di setiap login berikutnya. Jika HP hilang, hapus faktornya
di SQL Editor agar bisa mendaftar ulang:

```sql
delete from auth.mfa_factors
where user_id = (select id from auth.users where email = 'email-anda@gmail.com');
```

## Perintah

| Perintah | Fungsi |
|---|---|
| `npm run dev` | Server pengembangan |
| `npm run build` / `npm start` | Build & jalankan produksi |
| `npm run lint` | ESLint |
| `npm run typecheck` | Pemeriksaan TypeScript |
| `npm run test:db` | Uji migrasi, seed (110 soal demo), RLS, RPC ujian & admin, penilaian & timer di Postgres (PGlite, tanpa Docker) |
| `npm run test:import` | Uji parser import Excel/CSV dan template |
| `npm run test:exam` | Uji antrean simpan jawaban & pemisah rumus |
| `npm run test:webhook` | Uji pembatas webhook Mayar |
| `npm test` | Semua uji |
| `npm run backup` | Cadangan terenkripsi database + gambar produksi (lihat di bawah) |

## Cadangan & pemulihan

Cadangan di luar Supabase adalah pertahanan utama bila data dihapus atau disandera (ransomware, akun dibobol).
Isinya semua tabel `public`, data game Meowi Quest (schema `game`), dan akun login.
Butuh `npx supabase login` + `npx supabase link`; database produksi hanya dibaca.

```powershell
$env:BACKUP_PASSWORD = "kata sandi panjang"   # minimal 12 karakter; simpan di password manager
npm run backup                                # → backups/ayoasn-<waktu>.enc dan backups/gambar/
node scripts/backup.mjs restore backups/ayoasn-<waktu>.enc   # → file .sql
```

### Cadangan harian otomatis (Windows → Google Drive)

```powershell
winget install Google.GoogleDrive # sekali saja, lalu login dengan akun pemilik folder backup_ayoasn
powershell -ExecutionPolicy Bypass -File scripts\backup-harian.ps1
```

Skrip menanyakan kata sandi, mencari folder `backup_ayoasn` di Google Drive, lalu memasang jadwal "AyoASN Backup Harian"
(pukul 21.00, ubah dengan `-Jam`). Komputer harus menyala dan login; jadwal yang terlewat dikejar saat menyala lagi.
Gagal → muncul peringatan. Catatan: `%LOCALAPPDATA%\AyoASN\backup.log`. Di Drive tidak ada yang dihapus otomatis.

### Catatan

- Jalankan rutin (mis. tiap hari) dan **salin `backups/` ke tempat yang tidak selalu tersambung** (flashdisk,
  cloud lain). Tanpa kata sandinya, file `.enc` tidak bisa dibuka siapa pun, termasuk Anda.
- Memulihkan: tautkan dulu project baru (`npx supabase link --project-ref <project-baru>`), karena `--remote` selalu
  menuju project yang sedang tertaut, yaitu produksi bila belum diganti. Pastikan baris `Target:` dari
  `npx supabase db push --remote --dry-run` menyebut project baru, lalu terapkan migrasi
  (`npx supabase db push --remote`), jalankan file `.sql` hasil `restore` dengan `psql`, lalu unggah isi `backups/gambar/` ke bucket `question-images`. File `.sql` berisi data pribadi
  tanpa enkripsi: hapus setelah selesai. Bila alamat project berubah, URL gambar soal perlu disesuaikan.
  Setelah selesai, tautkan kembali ke produksi (`npx supabase link --project-ref <project-produksi>`) agar
  `npm run backup` dan migrasi berikutnya tidak mengarah ke project yang salah.

## Deploy (cPanel, Setup Node.js App)

Syarat: menu **Setup Node.js App** dengan Node.js **20.9+**, akses **Terminal** cPanel, dan RAM cukup untuk
build (±1–2 GB). Build dilakukan di server karena `sharp` (pengolah gambar) berbeda antara Windows dan Linux.

1. **Buat aplikasi** di *Setup Node.js App*: versi Node 20/22, *Application mode* `Production`,
   *Application root* `ayoasn`, *Application URL* `ayoasn.com`,
   *Application startup file* `.next/standalone/server.js`. Klik **Create**.
2. **Unggah kode** (zip tanpa `node_modules`, `.next`, `.env.local`) ke folder `~/ayoasn`, lalu ekstrak.
3. **Buat `~/ayoasn/.env.production`**. Nilai `NEXT_PUBLIC_*` ditanam saat build dan semuanya aman untuk publik:
   ```
   NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
   NEXT_PUBLIC_TURNSTILE_SITE_KEY=<site key asli, atau kosongkan>
   ```
4. **Build** di Terminal (perintah `source` disalin dari bagian atas halaman aplikasi di *Setup Node.js App*):
   ```bash
   source ~/nodevenv/ayoasn/22/bin/activate && cd ~/ayoasn
   npm ci && npm run build:cpanel
   ```
5. Klik **Restart** di *Setup Node.js App*, lalu buka https://ayoasn.com.
6. Pasang SSL (cPanel → **SSL/TLS Status** → *Run AutoSSL*), lalu daftarkan domain:
   - Supabase → Authentication → URL Configuration: *Site URL* `https://ayoasn.com`, *Redirect URLs*
     `https://ayoasn.com/auth/callback`.
   - Google Cloud → OAuth Client: *Authorized JavaScript origins* `https://ayoasn.com`. Jangan hapus *Authorized
     redirect URIs* `https://<project-ref>.supabase.co/auth/v1/callback`: tanpa itu semua login Google ditolak
     (`redirect_uri_mismatch`).
   - Cloudflare Turnstile: tambahkan hostname `ayoasn.com`.

**Pembaruan berikutnya:** unggah kode baru, jalankan langkah 4, lalu Restart. Alternatifnya, pakai
cPanel → **Git Version Control** dengan *Clone path* `/home/ayob9221/ayoasn`: setelah *Update from Remote*,
klik *Deploy HEAD Commit* dan `.cpanel.yml` menjalankan langkah 4 serta restart otomatis. Bila ada migrasi baru,
jalankan dulu `npx supabase db push --remote` dari komputer pengembang.

## Deploy (Helipod)

Helipod hanya menjalankan aplikasi; database, Auth, dan Storage tetap di Supabase. Build memakai `Dockerfile`.

1. Containers → **Add Service** → **Git** → **Github** → pilih repo ini, *Deploy branch* `master`.
   Helipod otomatis memakai `Dockerfile` di root.
2. Tab **Variables** (dipakai saat build, semuanya aman untuk publik):
   `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`.
   Build gagal dengan pesan "belum diisi" bila dua yang pertama kosong.
3. Tab **Deployments** → **Deploy**. Setelah *Live*: **Make public accessible** (port **3000**) untuk domain
   `*.helipod.app`, atau Settings → **Networking & Domains** → **Custom domain** untuk domain sendiri.
4. Daftarkan domain seperti langkah 6 bagian cPanel (Supabase Site URL & Redirect URLs, Google Cloud
   *Authorized JavaScript origins*, hostname Turnstile).

Uji lokal (opsional): `docker build --secret id=build_env,src=.env.local -t ayoasn .` lalu
`docker run -p 3000:3000 ayoasn`.

## Pembayaran (Mayar)

Aktif bila `MAYAR_API_KEY` dan `SUPABASE_SECRET_KEY` terisi; berlaku untuk bundel dan paket premium yang punya
**Harga**. Alur: `create_order` (harga dari database) → `/bayar/[id]` → **Bayar dengan QRIS** membuat payment request
Mayar dan membuka checkout-nya → peserta membayar → status dicek ke API Mayar (saat webhook `/api/mayar/webhook`
masuk, dan saat peserta membuka halaman bayar atau dashboard) → `fulfill_order` → akses aktif selamanya.
Isi webhook Mayar tidak bertanda tangan, jadi tidak pernah dipercaya langsung; panggilan beruntun digabung menjadi
paling banyak satu pengecekan per 40 detik (`lib/webhook-queue.ts`) agar banjir permintaan palsu tidak menghabiskan kuota API. Tautan bayar berlaku 7 hari.

1. Daftar di [mayar.id](https://mayar.id), verifikasi akun, lalu aktifkan hanya **QRIS** di *Settings → Payment Methods*.
   Halaman checkout Mayar mengikuti pengaturan ini, dan halaman bayar di web hanya menawarkan QRIS.
2. *Integration → API Keys*: buat kunci tipe **Read & Write** → `MAYAR_API_KEY` (kunci *Read Only* tidak bisa
   membuat pembayaran).
3. *Integration → Webhook*: isi URL `https://ayoasn.com/api/mayar/webhook`.
4. Supabase *Project Settings → API Keys → Secret key* → `SUPABASE_SECRET_KEY`.
5. Jalankan migrasi (`npx supabase db push --remote`), isi kedua variabel di server (Helipod: *Variables*; cPanel:
   `~/ayoasn/.env.production`), lalu deploy ulang.

Uji dulu di sandbox: akun & kunci dari [web.mayar.io](https://web.mayar.io), `MAYAR_API_URL=https://api.mayar.io/hl/v2`,
dan `NEXT_PUBLIC_SITE_URL=http://localhost:3000` agar peserta kembali ke server lokal. Untuk produksi kosongkan
`MAYAR_API_URL` dan pakai kunci dari web.mayar.id.

## Verifikasi pembayaran manual (admin)

Bila pembayaran sudah masuk di Mayar tetapi akses belum terbuka, buka **Admin → Transaksi** lalu **Verifikasi**
(`admin_approve_order` → `fulfill_order`, akses aktif selamanya) atau **Tolak** (`admin_reject_order`). Setiap langkah
membuat notifikasi peserta (trigger `orders_notify`), tampil di lonceng header dan `/notifikasi`. `confirm_payment` dan
`orders.confirmed_at` adalah sisa alur QRIS manual yang sudah dihapus; hanya dipakai untuk menampilkan order lama.
