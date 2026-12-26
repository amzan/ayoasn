// Uji penutupan tautan bayar Mayar, dengan Mayar dan database tiruan. Jalankan: npm run test:mayar
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

process.env.NEXT_PUBLIC_SUPABASE_URL = "http://db.test";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = process.env.SUPABASE_SECRET_KEY = process.env.MAYAR_API_KEY = "uji";
process.env.MAYAR_API_URL = "http://mayar.test";
registerHooks({
  resolve(name, ctx, next) {
    if (name === "@/lib/push") return { url: "data:text/javascript,export const pushPaidOrder=()=>{}", shortCircuit: true };
    if (name === "next/server") return next("next/server.js", ctx);
    return next(name.startsWith("@/") ? new URL(`../${name.slice(2)}.ts`, import.meta.url).href : name, ctx);
  },
});
const { closeMayarPayment, getMayarCheckoutUrl, syncPendingOrders } = await import("../lib/mayar.ts");

let status = ""; // status di Mayar; "" = tidak dikenal
let onClose = () => {};
let log = [];
let expiredAt = "";
let billed = 0; // nominal tagihan yang dibuat
let paidAmount; // nominal yang dibayar menurut Mayar
let closeTimesOut = false;
let saved = [{ id: "o1" }]; // baris yang cocok saat order diperbarui
globalThis.fetch = (async (input, init) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.startsWith("http://db.test")) {
    log.push(`order ${init?.body} ${decodeURIComponent(new URL(url).search)}`);
    return Response.json(saved);
  }
  if (url.endsWith("/close")) {
    log.push("tutup");
    onClose();
    if (closeTimesOut) throw new DOMException("lambat", "TimeoutError");
    return Response.json({ statusCode: 200, messages: "failed" });
  }
  if (url.endsWith("/create")) {
    ({ expiredAt, amount: billed } = JSON.parse(init.body));
    return Response.json({ statusCode: 200, data: { id: "m2", link: "http://bayar" } });
  }
  if (status === "error") return new Response("rusak", { status: 500 });
  return status ? Response.json({ statusCode: 200, data: { status, amount: paidAmount, linkUrl: "http://lama" } }) : Response.json({ statusCode: 404 }, { status: 404 });
});
console.error = () => {};

async function close(from, to = from) {
  status = from;
  onClose = () => void (status = to);
  log = [];
  return { ok: await closeMayarPayment("o1", "m1"), closed: log.includes("tutup"), released: log.some((l) => l.startsWith("order")) };
}
assert.deepEqual(await close("unpaid", "closed"), { ok: true, closed: true, released: true });
assert.match(log.at(-1), /"mayar_id":null.*id=eq\.o1.*mayar_id=eq\.m1/);
console.log("  ✓ tautan terbuka ditutup, lalu dilepas dari order");
assert.deepEqual(await close("closed"), { ok: true, closed: false, released: true });
assert.deepEqual(await close(""), { ok: true, closed: false, released: true });
console.log("  ✓ tautan yang sudah tertutup atau tidak dikenal langsung dilepas");
assert.deepEqual(await close("unpaid"), { ok: false, closed: true, released: false });
assert.deepEqual(await close("error"), { ok: false, closed: false, released: false });
console.log("  ✓ Mayar gagal menutup atau tidak bisa dihubungi: order tidak diubah");
closeTimesOut = true;
assert.deepEqual(await close("unpaid", "closed"), { ok: true, closed: true, released: true });
assert.deepEqual(await close("unpaid"), { ok: false, closed: true, released: false });
closeTimesOut = false;
console.log("  ✓ Mayar lambat menjawab: status yang menentukan");
assert.deepEqual(await close("paid"), { ok: false, closed: false, released: false });
assert.deepEqual(await close("unpaid", "paid"), { ok: false, closed: true, released: false });
console.log("  ✓ sudah dibayar, juga tepat saat ditutup: order tidak diubah");

const order = { id: "o1", amount: 49000, title: "Uji", email: null, mayarId: null, qris: false, createdAt: new Date().toISOString() };
log = [];
assert.equal(await getMayarCheckoutUrl(order), "http://bayar");
assert.match(log[0], /amount=eq\.49000/);
assert.equal(billed, 49500);
await getMayarCheckoutUrl({ ...order, qris: true });
assert.equal(billed, 49000);
console.log("  ✓ QRIS tanpa biaya layanan, metode lain ditambah Rp500");
assert.equal(new Date(expiredAt) - new Date(order.createdAt), 7 * 86_400_000);
const voucherEndsAt = new Date(Date.now() + 3_600_000).toISOString();
await getMayarCheckoutUrl({ ...order, voucherEndsAt });
assert.equal(expiredAt, voucherEndsAt);
await getMayarCheckoutUrl({ ...order, voucherEndsAt: new Date(Date.now() + 30 * 86_400_000).toISOString() });
assert.equal(new Date(expiredAt) - new Date(order.createdAt), 7 * 86_400_000);
console.log("  ✓ tautan berakhir bersama voucher game, paling lama 7 hari");
const open = { ...order, mayarId: "m1" };
const reopen = async (qris, to) => {
  status = "unpaid";
  paidAmount = 49000;
  onClose = () => void (status = to);
  log = [];
  billed = 0;
  return { url: await getMayarCheckoutUrl({ ...open, qris }), closed: log.includes("tutup"), billed };
};
assert.deepEqual(await reopen(true, "closed"), { url: "http://lama", closed: false, billed: 0 });
assert.deepEqual(await reopen(false, "closed"), { url: "http://bayar", closed: true, billed: 49500 });
assert.match(log.at(-1), /"mayar_id":"m2".*mayar_id=is\.null/);
assert.deepEqual(await reopen(false, "unpaid"), { url: null, closed: true, billed: 0 });
assert.deepEqual(await reopen(false, "paid"), { url: null, closed: true, billed: 0 });
console.log("  ✓ metode sama memakai tautan lama; ganti metode menutupnya dulu, tidak pernah ada dua tagihan terbuka");
saved = []; // voucher dipasang di tab lain saat tautan sedang dibuat
assert.equal(await getMayarCheckoutUrl(order), null);
console.log("  ✓ tautan dengan nominal lama tidak dipakai");

status = "paid";
saved = [{ id: "o1", amount: 49000, mayar_id: "m1" }];
const fulfilled = async (amount) => {
  paidAmount = amount;
  log = [];
  await syncPendingOrders({ orderId: "o1" });
  return log.filter((l) => l.includes("p_amount")).map((l) => JSON.parse(l.slice(6, l.indexOf("}") + 1)).p_amount);
};
assert.deepEqual(await fulfilled(49500), [49000]);
assert.deepEqual(await fulfilled(49000), [49000]);
for (const wrong of [48999, 49499, 49501, 500, undefined]) assert.deepEqual(await fulfilled(wrong), []);
console.log("  ✓ lunas dengan atau tanpa biaya layanan; nominal lain ditolak");
