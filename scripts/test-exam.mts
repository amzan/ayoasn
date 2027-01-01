// Uji logika klien ujian (tanpa browser). Jalankan: npm run test:exam
import assert from "node:assert/strict";
import katex from "katex";
import { createAnswerSync, type Answer, type SendResult } from "../lib/exam/answer-sync.ts";
import { evaluate, levelOf } from "../lib/exam/evaluation.ts";
import { buildPreview, type PreviewRow } from "../lib/exam/preview.ts";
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
// "%" polos di dalam rumus tidak boleh jadi komentar LaTeX
{
  const [, math] = splitMath("Hasil dari $62{,}5% \\times 480 + 12{,}5% \\times 640 - 35% \\times 1.000$ adalah ....");
  assert.equal(math.text, "62{,}5\\% \\times 480 + 12{,}5\\% \\times 640 - 35\\% \\times 1.000");
  const html = katex.renderToString(math.text, { throwOnError: true });
  assert.ok(html.includes("640") && html.includes("1.000"), "rumus tampil utuh");
  assert.equal(splitMath("$25\\%$ dan 50%")[0].text, "25\\%", "yang sudah di-escape tetap");
  assert.equal(splitMath("$25\\%$ dan 50%")[1].text, " dan 50%", "teks biasa tidak diubah");
}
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
// Pratinjau admin: urutan & jumlah soal sama dengan start_attempt, soal nonaktif dilewati, kunci tidak ikut
{
  const row = (id: string, subtest: "TWK" | "TIU" | "TKP", position: number, is_active = true) => ({
    position,
    question: {
      id, subtest, is_active, body: id, image_url: null, explanation: `bahas ${id}`, created_at: "2026-12-01",
      options: ["B", "A"].map((label) => ({ id: id + label, label, body: label, image_url: null, is_correct: subtest !== "TKP" && label === "B", weight: subtest === "TKP" ? (label === "A" ? 5 : 2) : null })),
    },
  }) as PreviewRow;
  const { payload, keys, notes } = buildPreview(
    {
      id: "p", slug: "p", title: "P", duration_minutes: 100,
      sections: [
        { subtest: "TIU", sort_order: 2, question_count: 1 },
        { subtest: "TWK", sort_order: 1, question_count: 2 },
        { subtest: "TKP", sort_order: 3, question_count: 2 },
      ],
    },
    [row("t2", "TIU", 5), row("w2", "TWK", 3), row("w0", "TWK", 1, false), row("w1", "TWK", 2), row("t1", "TIU", 4), row("k1", "TKP", 6)],
  );
  assert.deepEqual(payload.questions.map((q) => [q.no, q.id]), [[1, "w1"], [2, "w2"], [3, "t1"], [4, "k1"]]);
  assert.deepEqual(payload.sections.map((s) => [s.subtest, s.count, s.start]), [["TWK", 2, 1], ["TIU", 1, 3], ["TKP", 1, 4]]);
  assert.deepEqual(payload.questions[0].options.map((o) => o.label), ["A", "B"]);
  assert.ok(!/is_correct|weight|bahas/.test(JSON.stringify(payload)));
  assert.deepEqual(keys[0], { labels: { w1B: "Kunci" }, best: ["w1B"], explanation: "bahas w1" });
  assert.deepEqual(keys[3], { labels: { k1A: "Bobot 5", k1B: "Bobot 2" }, best: ["k1A"], explanation: "bahas k1" });
  assert.deepEqual(notes, ["1 soal cadangan TIU tidak ditampilkan.", "TKP kurang 1 soal."]);
  console.log("  ✓ pratinjau paket untuk admin");
}
console.log("\nSemua uji klien ujian lulus.");
