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
};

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
