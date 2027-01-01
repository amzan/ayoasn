// "Hasil $\frac{1}{2}$ + 3" → teks & rumus. "\$" = tanda dolar biasa.
// shortcut: hanya baris baru + $rumus$, tanpa markdown lain; tambah parser markdown bila admin butuh tebal/daftar.
export type Segment = { math: boolean; text: string };

export function splitMath(input: string): Segment[] {
  const out: Segment[] = [];
  const re = /(?<!\\)\$([^$\n]+?)(?<!\\)\$/g;
  let last = 0;
  for (const m of input.matchAll(re)) {
    if (m.index > last) out.push({ math: false, text: input.slice(last, m.index) });
    out.push({ math: true, text: m[1] });
    last = m.index + m[0].length;
  }
  if (last < input.length) out.push({ math: false, text: input.slice(last) });
  // "%" polos = komentar di LaTeX (sisa rumus hilang), jadi jadikan "\%"; yang sudah "\%" dibiarkan.
  return out.map((s) => (s.math ? { math: true, text: s.text.replace(/\\.|%/g, (m) => (m === "%" ? "\\%" : m)) } : { math: false, text: s.text.replace(/\\\$/g, "$") }));
}
