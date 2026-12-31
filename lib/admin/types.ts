import type { BankImageNotes } from "@/lib/admin/import-file";
import type { Difficulty, Subtest } from "@/lib/exam/types";

export type ActionResult<T = undefined> =
  | { ok: true; message?: string; redirectTo?: string; data?: T }
  | { ok: false; error: string };

export interface SectionStatus {
  subtest: Subtest;
  question_count: number;
  passing_grade: number;
  correct_points: number;
  /** Soal aktif yang terpasang. */
  assigned: number;
  assigned_inactive: number;
}

export interface AdminPackageSummary {
  id: string;
  slug: string;
  title: string;
  category: { id: string; name: string };
  difficulty: Difficulty;
  duration_minutes: number;
  is_premium: boolean;
  price: number | null;
  is_published: boolean;
  is_practice: boolean;
  updated_at: string;
  sections: SectionStatus[];
  attempts: number;
}

export interface AdminUserAccess {
  package_id: string;
  title: string;
  granted_at: string;
  expires_at: string | null;
  active: boolean;
}

export interface AdminUser {
  id: string;
  email: string | null;
  full_name: string | null;
  avatar_url: string | null;
  role: "user" | "admin";
  created_at: string;
  attempts: number;
  access: AdminUserAccess[];
}

export interface AdminStats {
  users: number;
  new_users_7d: number;
  questions: Record<Subtest, number> & { inactive: number };
  packages: { total: number; published: number; premium: number };
  attempts: { finished: number; in_progress: number; passed: number; avg_total: number | null };
  daily: { date: string; attempts: number; new_users: number }[];
  by_package: {
    id: string;
    title: string;
    attempts: number;
    participants: number;
    avg_total: number | null;
    avg_twk: number | null;
    avg_tiu: number | null;
    avg_tkp: number | null;
    best_total: number | null;
    pass_rate: number | null;
  }[];
  hardest: { id: string; subtest: Subtest; body: string; answered: number; correct_rate: number }[];
}

export interface ImportPreview {
  /** Jumlah gambar dari dalam file Excel yang akan diunggah. */
  images: number;
  total: number;
  valid: number;
  counts: Record<Subtest, number>;
  newTopics: string[];
  /** Paket tujuan dan jumlah soal yang akan dipasang. */
  packages: { title: string; count: number }[];
  /** Soal yang hanya masuk bank soal. */
  unassigned: number;
  errors: { row: number; messages: string[] }[];
  sample: { row: number; subtest: Subtest; topic: string | null; body: string; answer: string }[];
}

export interface ImportCommitResult {
  inserted: number;
  attached: number;
  topics_created: number;
  images?: number;
}

/** Laporan RPC admin_replace_question_bank. */
export interface BankReport {
  total: number;
  inserted: number;
  updated: number;
  unchanged: number;
  topics_created: number;
  attached: number;
  detached: number;
  /** archived + deleted */
  removed: number;
  /** Pernah dikerjakan peserta: dinonaktifkan. */
  archived: number;
  deleted: number;
  /** Soal yang diubah/dibuat di web setelah file diunduh dan akan tertimpa. */
  stale: number;
  /** Soal yang diubah dan pernah dikerjakan peserta. */
  history_changed: number;
  active_attempts: number;
  packages: { id: string; title: string; is_published: boolean; before: number; after: number; sections: SectionStatus[] }[];
  /** Judul paket yang tidak disebut di file. */
  untouched: string[];
}

export interface BankPreview {
  total: number;
  errors: { row: number; messages: string[] }[];
  errorCount: number;
  /** Pasangan nomor baris soal kembar yang sudah ada di bank soal. */
  duplicates: [number, number][];
  images: number;
  bankImages: BankImageNotes;
  exportedAt: string | null;
  /** null bila masih ada baris yang salah. */
  report: BankReport | null;
}

/** Laporan RPC admin_clear_questions. */
export interface ClearReport {
  deleted: number;
  /** Pernah dikerjakan peserta: dinonaktifkan, bukan dihapus. */
  archived: number;
  /** Dilepas dari paket ini, tetapi tetap ada karena dipakai paket lain. */
  shared: number;
  /** Jumlah paket yang isinya dikosongkan. */
  packages: number;
}
