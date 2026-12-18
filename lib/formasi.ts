import { connection } from "next/server";

// API publik yang dipakai sscasn.bkn.go.id/daftar-formasi (tanpa auth).
const API = "https://api-rekrutmen.bkn.go.id/portal/api";
const TTL = 30 * 60 * 1000;

export type Formasi = {
  id: string;
  instansi: string;
  jabatan: string;
  jenisFormasi: string;
  pendidikan: string;
  jurusan: string;
  lokasi: string;
  jumlah: number;
  usiaMin: number | null;
  usiaMax: number | null;
  gajiMin: number | null;
  gajiMax: number | null;
  logo: string;
};

// Peta logo dari sscasn.bkn.go.id (bundle logos.*.js), berkasnya disalin ke public/images/instansi.
const LOGOS: [string, string][] = [
  ["Badan Pengawasan Keuangan dan Pembangunan", "logo_badan_pengawasan_keuangan_dan_pembangunan_bpkp"],
  ["Badan Pemeriksa Keuangan", "logo_badan_pemeriksa_keuangan_bpk"],
  ["Badan Gizi Nasional", "logo_badan_gizi_nasional_bgn"],
  ["Badan Intelijen Negara", "logo_badan_intelijen_negara_bin"],
  ["Badan Pusat Statistik", "logo_badan_pusat_statistik_bps"],
  ["Badan Siber dan Sandi Negara", "logo_badan_siber_dan_sandi_negara_bssn"],
  ["Kejaksaan", "logo_kejaksaan_agung_kejagung"],
  ["Kementerian Agama", "logo_kementerian_agama_kemenag"],
  ["Kementerian Hak Asasi Manusia", "logo_kementerian_hak_asasi_manusia_kemenham"],
  ["Kementerian Hukum", "logo_kementerian_hukum_kemenkum"],
  ["Kementerian Imigrasi dan Pemasyarakatan", "logo_kementerian_imigrasi_dan_pemasyarakatan_kemenimipas"],
  ["Kementerian Kehutanan", "logo_kementerian_kehutanan_kemenhut"],
  ["Kementerian Kelautan dan Perikanan", "logo_kementerian_kelautan_dan_perikanan_kkp"],
  ["Kementerian Kependudukan", "logo_kementerian_kependudukan_dan_pembangunan_keluarga_kemendukbangga"],
  ["Kementerian Kesehatan", "logo_kementerian_kesehatan_kemenkes"],
  ["Kementerian Keuangan", "logo_kementerian_keuangan_kemenkeu"],
  ["Kementerian Koperasi", "logo_kementerian_koperasi_kemenkop"],
  ["Kementerian Luar Negeri", "logo_kementerian_luar_negeri_kemlu"],
  ["Kementerian Pemuda dan Olahraga", "logo_kementerian_pemuda_dan_olahraga_kemenpora"],
  ["Kementerian Pendidikan Dasar dan Menengah", "logo_kementerian_pendidikan_dasar_dan_menengah_kemendikdasmen"],
  ["Kementerian Pendidikan Tinggi", "logo_kementerian_pendidikan_tinggi_sains_dan_teknologi_kemdiktisaintek"],
  ["Kementerian Pertanian", "logo_kementerian_pertanian_kementan"],
  ["Kepolisian Negara", "logo_kepolisian_negara_republik_indonesia_polri"],
  ["Mahkamah Agung", "logo_mahkamah_agung_ma"],
];

function logoOf(instansi: string) {
  const i = instansi.toLowerCase();
  const f = LOGOS.find(([m]) => i.includes(m.toLowerCase()))?.[1] ?? "pancasila";
  return `/images/instansi/${f}.webp`;
}

type Row = {
  id: string;
  instansi: string;
  jenis_pengadaan: string;
  jenis_formasi: string;
  nama_jabatan: string;
  group_pendidikan: string | null;
  nama_pendidikan: string | null;
  lokasi_formasi: string;
  jumlah: number;
  usia_min: number | null;
  usia_max: number | null;
  penghasilan_min: number | null;
  penghasilan_max: number | null;
};

async function get<T>(path: string): Promise<T[]> {
  const res = await fetch(API + path, {
    cache: "no-store", // respons ~20 MB, melebihi batas data cache Next; disimpan di memori di bawah
    headers: { Origin: "https://sscasn.bkn.go.id" },
    signal: AbortSignal.timeout(60_000),
  });
  const json = (await res.json()) as {
    error: boolean;
    data: T[];
    message?: string;
  };
  if (!res.ok || json.error !== false || !Array.isArray(json.data))
    throw new Error(`SSCASN ${path}: ${json.message ?? res.status}`);
  return json.data;
}

async function load() {
  const events = await get<{ event_id: string }>("/event");
  const rows = (await Promise.all(events.map((e) => get<Row>(`/spf/${encodeURIComponent(e.event_id)}`)))).flat();
  const data: Formasi[] = rows
    .filter((r) => r.jenis_pengadaan === "CPNS")
    .map((r) => ({
      id: r.id,
      instansi: r.instansi,
      jabatan: r.nama_jabatan,
      jenisFormasi: r.jenis_formasi,
      pendidikan: r.group_pendidikan ?? "-",
      jurusan: r.nama_pendidikan ?? "",
      lokasi: r.lokasi_formasi,
      jumlah: r.jumlah,
      usiaMin: r.usia_min,
      usiaMax: r.usia_max,
      gajiMin: r.penghasilan_min,
      gajiMax: r.penghasilan_max,
      logo: logoOf(r.instansi),
    }))
    .sort((a, b) => b.jumlah - a.jumlah);
  return { data, fetchedAt: new Date() };
}

// shortcut: cache di memori proses, cocok untuk satu container Helipod; pindah ke tabel Supabase jika diskalakan ke banyak instance.
let cache: { data: Formasi[]; fetchedAt: Date } | null = null;
let pending: Promise<void> | null = null;

/** Data formasi CPNS dari SSCASN, diperbarui paling lama tiap 30 menit. Jika SSCASN gagal, data lama tetap dipakai. */
export async function getFormasi() {
  await connection(); // data per-request, jangan diprerender
  const stale = !cache || Date.now() - cache.fetchedAt.getTime() > TTL;
  if (stale && !pending) {
    pending = load()
      .then((c) => void (cache = c))
      .catch((e) => console.error("Gagal memuat formasi SSCASN", e))
      .finally(() => (pending = null));
  }
  if (!cache) await pending; // muatan pertama: tunggu; berikutnya: sajikan data lama sambil memperbarui
  if (!cache) throw new Error("Data formasi belum tersedia.");
  return cache;
}

const FALLBACK_MINISTRIES = LOGOS.map(([name]) => name)
  .filter((name) => /^kementerian\b/i.test(name))
  .sort((a, b) => a.localeCompare(b, "id"));

/** Daftar unik nama kementerian dari database formasi SSCASN (urut abjad). */
export async function getFormasiMinistries(): Promise<string[]> {
  try {
    const { data } = await getFormasi();
    const set = new Set<string>();
    for (const row of data) {
      const name = row.instansi.trim();
      if (/^kementerian\b/i.test(name)) set.add(name);
    }
    if (set.size > 0) return [...set].sort((a, b) => a.localeCompare(b, "id"));
  } catch {
    // Gunakan daftar kementerian bawaan bila API SSCASN sedang tidak terjangkau.
  }
  return FALLBACK_MINISTRIES;
}
