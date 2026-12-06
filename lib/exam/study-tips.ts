// Tips belajar per topik untuk halaman Evaluasi Belajarku. Topik di luar daftar memakai tips subtes.
import type { Subtest } from "./types";

const TOPIC_TIPS: Record<string, string[]> = {
  // TWK
  "Pilar Negara": [
    "Hafalkan butir Pancasila beserta nilai turunannya, lalu latih mengenali sila mana yang paling sesuai dengan sebuah kasus.",
    "Fokus UUD 1945 pada pasal yang sering keluar: hak & kewajiban warga (Ps. 27–34), lembaga negara, dan amandemen.",
    "Buat tabel perbandingan 4 pilar (Pancasila, UUD 1945, NKRI, Bhinneka Tunggal Ika) dengan contoh penerapan nyata.",
  ],
  Nasionalisme: [
    "Pahami bedanya nasionalisme dengan chauvinisme dan primordialisme — jebakan soal sering di sini.",
    "Kaitkan peristiwa sejarah (Kebangkitan Nasional, Sumpah Pemuda, Proklamasi) dengan nilai yang diwariskan.",
  ],
  Integritas: [
    "Pilih jawaban yang jujur, konsisten, dan tetap sesuai aturan meskipun merugikan diri sendiri.",
    "Pelajari contoh gratifikasi, konflik kepentingan, dan nepotisme — soal sering berupa kasus abu-abu.",
  ],
  "Bela Negara": [
    "Ingat 5 nilai dasar bela negara: cinta tanah air, sadar berbangsa, setia pada Pancasila, rela berkorban, kemampuan awal bela negara.",
    "Bedakan wujud bela negara fisik dan nonfisik; soal modern lebih banyak menguji yang nonfisik (profesi, lingkungan, digital).",
  ],
  "Bahasa Indonesia": [
    "Ulangi kaidah EYD V: huruf kapital, tanda baca, kata baku, dan penulisan kata depan vs awalan (di-).",
    "Latih menemukan ide pokok dan simpulan paragraf dengan membaca kalimat pertama dan terakhir lebih dulu.",
  ],
  // TIU
  "Verbal - Analogi": [
    "Tentukan hubungan pasangan pertama dalam satu kalimat (\"A adalah alat untuk B\"), lalu uji ke setiap opsi.",
    "Kenali pola hubungan umum: sebab-akibat, alat-fungsi, bagian-keseluruhan, tingkatan, dan sinonim/antonim.",
  ],
  "Verbal - Silogisme": [
    "Gambarkan premis dengan diagram Venn sederhana; jangan memakai pengetahuan umum di luar premis.",
    "Hafalkan pola: Semua A = B, sebagian C = A → sebagian C = B. Premis negatif menghasilkan simpulan negatif.",
  ],
  "Verbal - Analitis": [
    "Tuliskan semua syarat sebagai notasi singkat dan buat tabel/urutan posisi sebelum melihat pilihan jawaban.",
    "Kerjakan dari syarat yang paling mengikat (posisi pasti) lebih dulu, lalu eliminasi opsi yang melanggar.",
  ],
  "Numerik - Deret Angka": [
    "Cek berurutan: selisih tetap → selisih bertingkat → kali/bagi → pola selang-seling (dua deret bergantian).",
    "Hafalkan bilangan kuadrat sampai 25², kubik sampai 12³, dan bilangan prima < 100.",
  ],
  "Numerik - Hitung Cepat": [
    "Jangan hitung penuh: bulatkan dan bandingkan dengan opsi, atau lihat angka satuan terakhirnya.",
    "Hafalkan pecahan-persen umum (1/8 = 12,5%, 1/6 ≈ 16,7%, 3/8 = 37,5%) agar perkalian desimal lebih cepat.",
  ],
  "Numerik - Soal Cerita": [
    "Tuliskan yang diketahui dan ditanya dalam variabel sebelum menghitung; banyak jebakan ada di satuan.",
    "Kuasai rumus inti: jarak-kecepatan-waktu, kerja bersama, untung-rugi-diskon, perbandingan senilai/berbalik nilai.",
    "Coba substitusi opsi jawaban ke soal — sering lebih cepat daripada menyusun persamaan.",
  ],
  "Numerik - Perbandingan Kuantitatif": [
    "Sederhanakan kedua besaran ke bentuk yang sama (pecahan → desimal, akar → kuadrat) sebelum membandingkan.",
    "Jika ada variabel, uji nilai ekstrem (0, negatif, pecahan); bila hasil berubah, jawabannya tidak dapat ditentukan.",
  ],
  // TKP
  "Pelayanan Publik": [
    "Pilih respons yang ramah, cepat, sesuai prosedur, dan tetap melayani meski kondisinya sulit.",
    "Opsi terbaik biasanya menyelesaikan masalah warga sendiri lebih dulu, bukan sekadar melempar ke pihak lain.",
  ],
  "Jejaring Kerja": [
    "Utamakan opsi yang membangun kolaborasi dan saling menguntungkan, bukan yang hanya menguntungkan diri sendiri.",
    "Pilih sikap proaktif memperluas relasi kerja yang bermanfaat bagi organisasi.",
  ],
  "Sosial Budaya": [
    "Pilih sikap yang menghargai perbedaan dan mampu beradaptasi tanpa kehilangan prinsip.",
    "Hindari opsi yang menjauhi kelompok berbeda atau memaksakan kebiasaan sendiri.",
  ],
  "Teknologi Informasi dan Komunikasi": [
    "Pilih sikap mau belajar teknologi baru dan memakainya untuk mempercepat pekerjaan.",
    "Perhatikan etika digital: keamanan data, tidak menyebar hoaks, dan bijak di media sosial.",
  ],
  Profesionalisme: [
    "Utamakan tugas dan target organisasi di atas urusan pribadi, dengan cara yang tetap sesuai aturan.",
    "Pilih respons yang bertanggung jawab atas kesalahan sendiri dan segera memperbaikinya.",
  ],
  "Anti Radikalisme": [
    "Pilih sikap moderat: menolak kekerasan dan intoleransi, mengedukasi dengan cara damai, lalu melapor bila perlu.",
    "Pahami ciri radikalisme (anti-Pancasila, mengafirkan, memakai kekerasan) agar mudah mengenalinya dalam kasus.",
  ],
};

const SUBTEST_TIPS: Record<Subtest, string[]> = {
  TWK: [
    "Baca soal sampai habis — kata \"kecuali\" dan \"paling tepat\" sering menjadi jebakan.",
    "Pelajari dari pembahasan: catat satu fakta kunci dari setiap soal yang salah.",
  ],
  TIU: [
    "Latih soal berwaktu: targetkan ±1 menit per soal dan lewati soal yang buntu.",
    "Ulangi soal yang salah 2–3 hari kemudian tanpa melihat pembahasan untuk menguji pemahaman.",
  ],
  TKP: [
    "Bayangkan dirimu pegawai teladan: proaktif, solutif, taat aturan, dan mengutamakan kepentingan publik.",
    "Bandingkan opsi berpasangan; buang yang pasif, emosional, atau melempar tanggung jawab.",
  ],
};

export function tipsFor(subtest: Subtest, topic: string): string[] {
  return TOPIC_TIPS[topic] ?? SUBTEST_TIPS[subtest];
}

/** Strategi umum agar cepat paham dan skor maksimal. */
export const GENERAL_TIPS: { title: string; text: string }[] = [
  {
    title: "Belajar dari kesalahan, bukan dari soal baru",
    text: "Baca pembahasan setiap soal yang salah atau ragu, lalu tulis ulang alasannya dengan kata-katamu sendiri. Ini jauh lebih efektif daripada langsung mengerjakan paket baru.",
  },
  {
    title: "Pengulangan berjarak (spaced repetition)",
    text: "Ulangi topik lemah pada hari ke-1, ke-3, dan ke-7. Ingatan bertahan lebih lama dibanding belajar sekaligus semalam.",
  },
  {
    title: "Sesi pendek dan fokus",
    text: "Belajar 25 menit, istirahat 5 menit (Pomodoro). Satu sesi = satu topik, supaya otak tidak berpindah-pindah konteks.",
  },
  {
    title: "Uji diri sendiri, jangan hanya membaca",
    text: "Tutup catatan lalu coba jelaskan atau kerjakan lagi soalnya (active recall). Jika belum bisa, berarti belum paham.",
  },
  {
    title: "Urutan mengerjakan saat ujian",
    text: "Mulai dari subtes paling cepat bagimu (biasanya TKP/TWK), amankan poin, lalu habiskan sisa waktu di TIU. Tandai ragu dan kembali di akhir.",
  },
  {
    title: "Jangan biarkan soal kosong",
    text: "Tidak ada pengurangan nilai untuk jawaban salah. Isi semua soal sebelum waktu habis.",
  },
  {
    title: "Ulangi tryout setelah memperbaiki kelemahan",
    text: "Kerjakan ulang paket setelah mempelajari topik prioritas, lalu bandingkan evaluasinya untuk melihat kemajuan.",
  },
];
