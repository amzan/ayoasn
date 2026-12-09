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
  errors: { row: number; messages: string[] }[];
  sample: { row: number; subtest: Subtest; topic: string | null; body: string; answer: string }[];
}

export interface ImportCommitResult {
  inserted: number;
  attached: number;
  topics_created: number;
  images?: number;
}
