// Bentuk data yang dikembalikan RPC ujian. Sengaja tidak memuat kunci/bobot
// kecuali tipe Review*, yang hanya tersedia setelah ujian selesai.

export type Subtest = "TWK" | "TIU" | "TKP";
export type AttemptStatus = "in_progress" | "submitted" | "expired";
export type Difficulty = "sedang" | "sulit" | "sangat_sulit";

export interface PackageRef {
  id: string;
  slug: string;
  title: string;
}

export interface ExamOption {
  id: string;
  label: string; // label tampilan A–E setelah diacak
  body: string;
  image_url: string | null;
}

export interface ExamQuestion {
  no: number;
  id: string;
  subtest: Subtest;
  body: string;
  image_url: string | null;
  options: ExamOption[];
  answer: string | null;
  doubtful: boolean;
}

export interface ExamSection {
  subtest: Subtest;
  count: number;
  start: number;
}

export interface ExamPayload {
  attempt: {
    id: string;
    status: AttemptStatus;
    started_at?: string;
    deadline_at?: string;
    server_now?: string;
    duration_minutes?: number;
    package: PackageRef;
  };
  sections: ExamSection[];
  questions: ExamQuestion[];
}

export type SaveAnswerResult =
  | { ok: true; server_now: string; deadline_at: string }
  | { ok: false; reason: "TIME_UP" | "ATTEMPT_CLOSED"; status: AttemptStatus; server_now: string };

export interface SectionResult {
  subtest: Subtest;
  score: number;
  max_score: number;
  passing_grade: number;
  passed: boolean;
  total: number;
  answered: number;
  blank: number;
  correct: number | null; // null untuk TKP
  wrong: number | null;
}

export interface AttemptResult {
  id: string;
  status: Exclude<AttemptStatus, "in_progress">;
  package: PackageRef;
  started_at: string;
  submitted_at: string;
  duration_seconds: number;
  score_twk: number;
  score_tiu: number;
  score_tkp: number;
  score_total: number;
  correct_count: number;
  wrong_count: number;
  blank_count: number;
  passed: boolean;
  passing_total: number | null;
  sections: SectionResult[];
}

export interface ReviewOption extends ExamOption {
  is_correct: boolean;
  weight: number | null;
}

export interface ReviewQuestion {
  no: number;
  id: string;
  subtest: Subtest;
  topic: string | null;
  body: string;
  image_url: string | null;
  explanation: string | null;
  answer: string | null;
  doubtful: boolean;
  is_correct: boolean | null;
  points: number;
  options: ReviewOption[];
}

export interface AttemptReview {
  attempt_id: string;
  questions: ReviewQuestion[];
}

export interface LeaderboardEntry {
  rank: number;
  name: string;
  formation: string | null;
  avatar_url: string | null;
  score_total: number;
  score_twk: number;
  score_tiu: number;
  score_tkp: number;
  passed: boolean;
  is_me: boolean;
}

export interface Leaderboard {
  total_participants: number;
  entries: LeaderboardEntry[];
  me: LeaderboardEntry | null;
}
