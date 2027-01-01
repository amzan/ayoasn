// Kode error dari RPC database (lihat supabase/migrations/*_rpc.sql) → pesan untuk peserta.
const MESSAGES: Record<string, string> = {
  NOT_AUTHENTICATED: "Silakan masuk terlebih dahulu.",
  FORBIDDEN: "Anda tidak memiliki izin untuk tindakan ini.",
  PACKAGE_NOT_FOUND: "Paket tryout tidak ditemukan.",
  PREMIUM_REQUIRED: "Paket ini khusus Premium. Beli paket ini dulu untuk mengerjakannya.",
  NOT_FOR_SALE: "Paket ini tidak dijual.",
  ALREADY_OWNED: "Anda sudah memiliki paket ini.",
  ORDER_NOT_FOUND: "Pesanan tidak ditemukan.",
  ORDER_NOT_PENDING: "Pesanan ini sudah diproses.",
  ORDER_EXPIRED: "Pesanan ini sudah kedaluwarsa. Buat pesanan baru dari dashboard.",
  PAYMENT_LINK_OPEN: "Tautan bayar sebelumnya belum bisa ditutup, jadi voucher belum diubah. Coba lagi sebentar. Bila kamu sudah membayar, muat ulang halaman ini.",
  VOUCHER_INVALID: "Kode voucher tidak ditemukan, sudah kedaluwarsa, atau belum berlaku.",
  VOUCHER_EXPIRED: "Voucher di pesanan ini sudah hangus. Hapus vouchernya untuk membayar dengan harga normal.",
  VOUCHER_NEEDS_GOOGLE: "Voucher game hanya untuk akun Google. Keluar, lalu masuk dengan Google memakai email yang sama.",
  VOUCHER_NOT_COMBINABLE: "Voucher game tidak bisa digabung dengan promo lain. Pesanan ini sudah mendapat diskon.",
  VOUCHER_IN_USE: "Voucher ini sudah terpasang di pesanan lain. Hapus dulu dari pesanan itu untuk memakainya di sini.",
  VOUCHER_MIN_TRANSACTION: "Harga pesanan ini di bawah batas minimal voucher.",
  INVALID_VOUCHER_DATA: "Data voucher tidak valid.",
  VOUCHER_CODE_TAKEN: "Kode voucher sudah digunakan.",
  EBOOK_LOCKED: "Masuk dan selesaikan minimal 1 pembelian tryout premium atau bundel untuk mengunduh Catatan SKD CPNS 2026 secara gratis.",
  PAYMENT_UNAVAILABLE: "Pembayaran sedang tidak tersedia. Coba lagi beberapa saat lagi.",
  PACKAGE_INCOMPLETE: "Paket ini belum siap dikerjakan (jumlah soal belum lengkap).",
  TRYOUT_ON_HOLD: "Semua paket tryout sedang dalam pemeliharaan sementara (pembaruan soal). Silakan coba beberapa saat lagi.",
  ATTEMPT_NOT_FOUND: "Data ujian tidak ditemukan.",
  ATTEMPT_IN_PROGRESS: "Ujian masih berlangsung. Selesaikan dulu untuk melihat hasil.",
  ATTEMPT_CLOSED: "Ujian sudah selesai.",
  TIME_UP: "Waktu ujian telah habis.",
  INVALID_QUESTION: "Soal tidak valid untuk ujian ini.",
  INVALID_OPTION: "Pilihan jawaban tidak valid.",
  INVALID_REVIEW_DATA: "Pilih rating 1–5 bintang (komentar maksimal 300 karakter).",
  REVIEW_ALREADY_EXISTS: "Kamu sudah pernah mengirimkan ulasan tryout.",
  // Time Rush
  INVALID_SUBTEST: "Jenis tes tidak valid.",
  TIME_RUSH_LIMIT: "Kamu sudah memulai terlalu banyak sesi Time Rush. Coba lagi dalam satu jam.",
  TIME_RUSH_EMPTY: "Belum ada soal yang bisa kamu akses untuk tes ini.",
  TIME_RUSH_NOT_FOUND: "Sesi Time Rush tidak ditemukan. Mulai ulang tesnya.",
  TIME_RUSH_DONE: "Sesi Time Rush ini sudah dinilai. Mulai sesi baru.",
  TIME_RUSH_EXPIRED: "Sesi Time Rush sudah kedaluwarsa. Mulai sesi baru.",
  INVALID_ANSWERS: "Data jawaban tidak valid.",
  // Acara (Tryout Akbar)
  EVENT_NOT_FOUND: "Acara tidak ditemukan.",
  INVALID_EVENT_DATA: "Pengaturan acara tidak valid.",
  EVENT_FULL: "Maaf, kuota peserta sudah penuh.",
  EVENT_BUNDLE_REQUIRED: "Tryout Akbar ini khusus pembeli paket. Beli paketnya dulu, lalu kamu otomatis terdaftar.",
  EVENT_NOT_REGISTERED: "Daftar dulu di halaman Tryout Akbar untuk mengikuti tryout ini.",
  EVENT_NOT_OPEN: "Tryout Akbar belum dibuka. Kembali lagi sesuai jadwal.",
  EVENT_CLOSED: "Tryout Akbar sudah ditutup.",
  EVENT_ALREADY_DONE: "Kamu sudah mengerjakan Tryout Akbar. Setiap peserta hanya punya satu kesempatan.",
  // Admin
  INVALID_QUESTION_DATA: "Data soal tidak valid.",
  INVALID_PACKAGE_DATA: "Data paket tidak valid.",
  INVALID_FLASH_SALE_DATA: "Pengaturan Flash Sale tidak valid.",
  BANK_CHANGED:
    "Bank soal berubah sejak terakhir diperiksa, jadi belum ada yang disimpan. Periksa sekali lagi lalu ulangi.",
  HOLD_REQUIRED: "Aktifkan Hold Semua Tryout dulu. Belum ada soal yang dihapus.",
  QUESTION_NOT_FOUND: "Soal tidak ditemukan.",
  QUESTION_IN_USE: "Soal sudah pernah dikerjakan peserta.",
  PACKAGE_IN_USE: "Paket sudah pernah dikerjakan peserta.",
  SLUG_TAKEN: "Slug sudah dipakai. Gunakan slug lain.",
  USER_NOT_FOUND: "Pengguna tidak ditemukan.",
  // Affiliate
  PAYOUT_MIN: "Jumlah pencairan di bawah batas minimal.",
  PAYOUT_BALANCE: "Jumlah pencairan melebihi saldo komisi.",
  PAYOUT_PENDING: "Masih ada pengajuan pencairan yang menunggu diproses.",
  PAYOUT_NOT_PENDING: "Pengajuan ini sudah diproses.",
  INVALID_PAYOUT_DATA: "Data pencairan tidak lengkap atau tidak valid.",
  INVALID_AFFILIATE_SETTINGS: "Pengaturan affiliate tidak valid.",
  INVALID_PAYOUT_ACCOUNT:
    "Data rekening tidak valid. Nomor rekening 5–20 angka; nomor HP e-wallet diawali 08 (atau +62).",
  PAYOUT_ACCOUNT_REQUIRED: "Simpan rekening bank atau e-wallet terlebih dahulu.",
};

// Kode error bawaan Postgres yang mungkin muncul dari penulisan langsung ke tabel.
const PG_MESSAGES: Record<string, string> = {
  "23505": "Data yang sama sudah ada (nama atau slug harus unik).",
  "23503": "Data ini masih dipakai oleh data lain sehingga tidak bisa dihapus.",
  "23514": "Isian tidak memenuhi aturan format.",
  "57014": "Proses terlalu lama sehingga dibatalkan. Tidak ada data yang berubah. Coba lagi.",
  "42501": "Anda tidak memiliki izin untuk tindakan ini.",
};

export function rpcErrorCode(error: { message?: string } | null | undefined): string | null {
  if (!error?.message) return null;
  const code = error.message.trim();
  return code in MESSAGES ? code : null;
}

export function rpcErrorMessage(error: { message?: string } | null | undefined): string {
  const code = rpcErrorCode(error);
  return code ? MESSAGES[code] : "Terjadi kesalahan. Silakan coba lagi.";
}

export function messageForCode(code: string): string {
  return MESSAGES[code] ?? "Terjadi kesalahan. Silakan coba lagi.";
}

/** Pesan lengkap untuk panel admin: pesan kode + rincian (DETAIL) dari database bila ada. */
export function dbErrorMessage(
  error: { message?: string; details?: string | null; code?: string } | null | undefined,
): string {
  if (!error) return "Terjadi kesalahan. Silakan coba lagi.";
  const code = rpcErrorCode(error);
  if (code) return error.details ? `${MESSAGES[code]} ${error.details}` : MESSAGES[code];
  if (error.code && error.code in PG_MESSAGES) return PG_MESSAGES[error.code];
  return "Terjadi kesalahan. Silakan coba lagi.";
}
