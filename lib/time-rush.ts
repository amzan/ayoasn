export type TimeRushSubtest = "TIU" | "TWK" | "TKP";

export const TIME_RUSH_SECONDS = 54.5;
export const TIME_RUSH_MS = 54_500;

export interface TimeRushConfig {
  subtest: TimeRushSubtest;
  slug: string;
  title: string;
  questionCount: number;
  description: string;
  needsPaperPen: boolean;
}

export const TIME_RUSH_TESTS: TimeRushConfig[] = [
  {
    subtest: "TIU",
    slug: "tiu",
    title: "Tes Inteligensia Umum (TIU)",
    questionCount: 16,
    description: "16 soal hitungan, deret, & logika. Siapkan kertas & pena sebelum mulai.",
    needsPaperPen: true,
  },
  {
    subtest: "TWK",
    slug: "twk",
    title: "Tes Wawasan Kebangsaan (TWK)",
    questionCount: 13,
    description: "13 soal penalaran kebangsaan dengan target ketepatan sempurna.",
    needsPaperPen: false,
  },
  {
    subtest: "TKP",
    slug: "tkp",
    title: "Tes Karakteristik Pribadi (TKP)",
    questionCount: 45,
    description: "45 soal studi kasus ASN; wajib memilih opsi berbobot sempurna (5 poin).",
    needsPaperPen: false,
  },
];

export function getTimeRushConfig(slugOrSubtest: string): TimeRushConfig | null {
  const key = slugOrSubtest.trim().toLowerCase();
  return TIME_RUSH_TESTS.find((t) => t.slug === key || t.subtest.toLowerCase() === key) ?? null;
}

export interface TimeRushQuestion {
  id: string;
  body: string;
  image_url: string | null;
  options: {
    id: string;
    label: string;
    body: string;
    image_url: string | null;
  }[];
}

export interface TimeRushAnswerInput {
  questionId: string;
  optionId: string | null;
  elapsedMs: number;
}

export interface TimeRushEvaluation {
  subtest: TimeRushSubtest;
  totalQuestions: number;
  perfectCount: number;
  accuracyPercent: number;
  avgSeconds: number;
  totalSeconds: number;
  items: {
    number: number;
    elapsedMs: number;
    perfect: boolean;
  }[];
}
