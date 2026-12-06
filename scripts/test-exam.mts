// Uji logika klien ujian (tanpa browser). Jalankan: npm run test:exam
import assert from "node:assert/strict";
import { createAnswerSync, type Answer, type SendResult } from "../lib/exam/answer-sync.ts";
import { evaluate, levelOf } from "../lib/exam/evaluation.ts";
import { splitMath } from "../lib/exam/rich-text.ts";
import type { ReviewQuestion, SectionResult } from "../lib/exam/types.ts";

const tick = () => new Promise((r) => setTimeout(r, 0));

// splitMath
assert.deepEqual(splitMath("Hasil $\\frac{1}{2}$ + 3"), [
  { math: false, text: "Hasil " },
  { math: true, text: "\\frac{1}{2}" },
  { math: false, text: " + 3" },
]);
assert.deepEqual(splitMath("Harga \\$5 dan $x$"), [
  { math: false, text: "Harga $5 dan " },
  { math: true, text: "x" },
]);
assert.deepEqual(splitMath("tanpa rumus $ tunggal"), [{ math: false, text: "tanpa rumus $ tunggal" }]);
console.log("  ✓ splitMath");

// answer-sync: urutan, jawaban terbaru menang, gagal → tetap di antrean
{
  const sent: string[] = [];
  let online = false;
  const sync = createAnswerSync(async (q, a) => {
    await tick();
    if (!online) return "retry";
    sent.push(`${q}=${a.optionId}`);
    return "ok";
  });
  await sync.set("q1", { optionId: "a", doubtful: false });
  assert.equal(sync.pending(), 1, "gagal kirim tetap di antrean");
  sync.set("q1", { optionId: "b", doubtful: false }); // ganti saat offline
  sync.set("q2", { optionId: "c", doubtful: true });
  await sync.flush();
  online = true;
  await sync.flush();
  assert.deepEqual(sent, ["q1=b", "q2=c"]);
  assert.equal(sync.pending(), 0);
  console.log("  ✓ antrean offline → terkirim saat online, versi terbaru menang");
}
{
  // perubahan saat pengiriman berlangsung tidak hilang
  const sent: string[] = [];
  let release!: () => void;
  const sync = createAnswerSync(async (q, a: Answer): Promise<SendResult> => {
    if (sent.length === 0) await new Promise<void>((r) => (release = r));
    sent.push(`${q}=${a.optionId}`);
    return "ok";
  });
  const p = sync.set("q1", { optionId: "a", doubtful: false });
  await tick();
  sync.set("q1", { optionId: "b", doubtful: false });
  release();
  await p;
  assert.deepEqual(sent, ["q1=a", "q1=b"]);
  console.log("  ✓ jawaban yang diubah saat sedang dikirim tetap tersimpan");
}
{
  const states: boolean[] = [];
  const sync = createAnswerSync(async () => "closed", (s) => states.push(s.closed));
  await sync.set("q1", { optionId: "a", doubtful: false });
  assert.equal(states.at(-1), true);
  console.log("  ✓ ujian ditutup server dilaporkan");
}

// evaluasi belajar: level per topik, prioritas, jarak ambang, kebiasaan
{
  let no = 0;
  const q = (
    subtest: "TWK" | "TIU" | "TKP",
    topic: string,
    outcome: "benar" | "salah" | "kosong" | number,
    doubtful = false,
  ): ReviewQuestion => ({
    no: ++no,
    id: `q${no}`,
    subtest,
    topic,
    body: "",
    image_url: null,
    explanation: null,
    options: [],
    doubtful,
    answer: outcome === "kosong" ? null : "x",
    is_correct: subtest === "TKP" ? null : outcome === "benar",
    points: typeof outcome === "number" ? outcome : outcome === "benar" ? 5 : 0,
  });
  const qs = [
    ...[1, 2, 3, 4, 5].map(() => q("TWK", "Pilar Negara", "benar")),
    q("TWK", "Integritas", "salah", true),
    q("TWK", "Integritas", "kosong"),
    q("TWK", "Integritas", "benar", true),
    q("TWK", "Integritas", "salah", true),
    q("TIU", "Verbal - Analogi", "benar"),
    q("TIU", "Verbal - Analogi", "benar"),
    q("TIU", "Verbal - Analogi", "salah"),
    q("TKP", "Profesionalisme", 5),
    q("TKP", "Profesionalisme", 3),
    q("TKP", "Profesionalisme", 4),
  ];
  const sec = (subtest: "TWK" | "TIU" | "TKP", score: number, max: number, passing: number, total: number): SectionResult => ({
    subtest,
    score,
    max_score: max,
    passing_grade: passing,
    passed: score >= passing,
    total,
    answered: total,
    blank: 0,
    correct: null,
    wrong: null,
  });
  const ev = evaluate(
    {
      sections: [sec("TWK", 30, 45, 35, 9), sec("TIU", 10, 15, 10, 3), sec("TKP", 12, 15, 10, 3)],
      score_total: 52,
      duration_seconds: 600,
      status: "submitted",
      blank_count: 1,
    },
    qs,
    { durationMinutes: 100, previous: { score_total: 40, sections: [{ subtest: "TWK", score: 20 }] } },
  );
  const by = (k: string) => ev.topics.find((t) => t.key === k)!;
  assert.equal(by("TWK:Pilar Negara").level, "kuat");
  assert.equal(by("TWK:Integritas").level, "lemah");
  assert.deepEqual(by("TWK:Integritas").missedNos, [6, 7, 9]);
  assert.equal(by("TWK:Integritas").blank, 1);
  assert.equal(by("TWK:Integritas").doubtfulRight, 1);
  assert.equal(by("TIU:Verbal - Analogi").level, "sedang");
  assert.equal(by("TKP:Profesionalisme").mastery, 12 / 15);
  assert.equal(by("TKP:Profesionalisme").level, "sedang");
  assert.equal(ev.priorities[0].key, "TWK:Integritas", "subtes belum lulus dengan poin hilang terbanyak didahulukan");
  assert.ok(!ev.priorities.some((t) => t.level === "kuat"));
  assert.deepEqual(ev.counts, { lemah: 1, sedang: 2, kuat: 1, belum: 0 });
  assert.equal(ev.lowEffort, false);
  const twk = ev.sections.find((s) => s.subtest === "TWK")!;
  assert.equal(twk.need, 1); // (35 − 30) / 5 poin per soal
  assert.equal(twk.delta, 10);
  assert.equal(ev.sections.find((s) => s.subtest === "TIU")!.delta, null);
  assert.equal(ev.totalDelta, 12);
  assert.ok(ev.insights.some((x) => x.title === "1 soal dibiarkan kosong"));
  assert.ok(ev.insights.some((x) => x.title.startsWith("Selesai cepat")));
  assert.equal(levelOf("TKP", 0.84), "kuat");
  assert.equal(levelOf("TIU", 0.59), "lemah");
  console.log("  ✓ evaluasi belajar");

  // Sesi yang ditinggalkan: sebagian besar kosong → "belum", tanpa prioritas dan tanpa saran waktu.
  const blankQs = qs.map((x, i) => (i < 12 ? { ...x, answer: null, is_correct: x.subtest === "TKP" ? null : false, points: 0, doubtful: false } : x));
  const ev2 = evaluate(
    {
      sections: [sec("TWK", 0, 45, 35, 9), sec("TIU", 0, 15, 10, 3), sec("TKP", 12, 15, 10, 3)],
      score_total: 12,
      duration_seconds: 6000,
      status: "expired",
      blank_count: 12,
    },
    blankQs,
    { durationMinutes: 100 },
  );
  assert.equal(ev2.lowEffort, true);
  assert.equal(ev2.answered, 3);
  assert.equal(ev2.topics.find((t) => t.key === "TWK:Integritas")!.level, "belum");
  assert.equal(ev2.counts.belum, 3);
  assert.ok(ev2.priorities.every((t) => t.level !== "belum"));
  assert.ok(ev2.insights[0].title.startsWith("Sebagian besar soal belum dijawab"));
  assert.ok(!ev2.insights.some((x) => x.title.startsWith("Waktu habis")));
  console.log("  ✓ evaluasi sesi yang sebagian besar kosong");
}
console.log("\nSemua uji klien ujian lulus.");
