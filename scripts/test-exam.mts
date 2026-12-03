// Uji logika klien ujian (tanpa browser). Jalankan: npm run test:exam
import assert from "node:assert/strict";
import { createAnswerSync, type Answer, type SendResult } from "../lib/exam/answer-sync.ts";
import { splitMath } from "../lib/exam/rich-text.ts";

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
console.log("\nSemua uji klien ujian lulus.");
