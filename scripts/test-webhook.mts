// Uji pembatas webhook Mayar. Jalankan: npm run test:webhook
import assert from "node:assert/strict";
import { createWebhookQueue, readSmallJson } from "../lib/webhook-queue.ts";

const GAP = 200;
function setup(known: string[] = []) {
  const log: (string[] | "terbaru")[] = [];
  const enqueue = createWebhookQueue(async (f) => {
    log.push(f ? f.mayarIds : "terbaru");
    return f ? f.mayarIds.filter((i) => known.includes(i)).length : 0;
  }, GAP);
  return { log, enqueue };
}

{
  const { log, enqueue } = setup(["asli"]);
  await enqueue(["asli"])!();
  assert.deepEqual(log, [["asli"]]);
  console.log("  ✓ satu webhook asli: langsung, hanya order-nya yang dicek");
}
{
  const { log, enqueue } = setup();
  await enqueue(["tak-dikenal"])!();
  assert.deepEqual(log, [["tak-dikenal"], "terbaru"]);
  console.log("  ✓ id tidak dikenal: order terbaru dicek");
}
{
  const { log, enqueue } = setup(["asli"]);
  await enqueue([])!(); // giliran pertama terpakai penyerang
  const start = Date.now();
  const jobs = Array.from({ length: 1000 }, (_, i) => enqueue(i === 20 ? ["asli"] : [`palsu-${i}`])).filter((j) => j !== null);
  assert.equal(jobs.length, 1);
  await jobs[0]();
  assert.ok(Date.now() - start >= GAP - 20, "jeda tidak dihormati");
  assert.equal(log.length, 3); // terbaru | [id], terbaru
  assert.ok(log[1].includes("asli") && log[1].length === 40);
  console.log("  ✓ banjir 1.000 panggilan: satu pengecekan, pembayaran asli tetap ikut");
}
{
  let fail = true;
  const enqueue = createWebhookQueue(async () => {
    if (fail) throw new Error("x");
    return 1;
  }, 0);
  await assert.rejects(enqueue(["a"])!());
  fail = false;
  await enqueue(["a"])!();
  console.log("  ✓ galat tidak membuat antrean macet");
}
{
  const req = (body: BodyInit, headers = {}) =>
    new Request("http://x.test", { method: "POST", body, headers, duplex: "half" } as RequestInit);
  assert.deepEqual(await readSmallJson(req('{"event":"é"}'), 100), { event: "é" });
  assert.equal(await readSmallJson(req("bukan json"), 100), null);
  assert.equal(await readSmallJson(req(JSON.stringify("a".repeat(200))), 100), null);
  let pulled = 0;
  const endless = new ReadableStream({ pull: (c) => (pulled++, c.enqueue(new Uint8Array(60))) });
  assert.equal(await readSmallJson(req(endless), 100), null);
  assert.ok(pulled < 10, "body besar terus dibaca");
  console.log("  ✓ body dibatasi walau tanpa Content-Length");
}
console.log("\nSemua uji webhook lulus.");
