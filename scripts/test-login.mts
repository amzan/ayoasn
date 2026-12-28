// Uji pengalihan login (www dan kode login yang jatuh ke beranda). Jalankan: npm run test:login
import assert from "node:assert/strict";
import { loginRedirect } from "../lib/login-redirect.ts";

const go = (url: string, method = "GET") => {
  const u = new URL(url);
  const r = loginRedirect("https://ayoasn.com", { method, host: u.host, pathname: u.pathname, params: u.searchParams });
  return r && (r.origin ?? "") + r.pathname + r.search;
};
assert.equal(go("https://www.ayoasn.com/login?next=%2Fdashboard"), "https://ayoasn.com/login?next=%2Fdashboard");
assert.equal(go("https://www.ayoasn.com/?ref=ABC"), "https://ayoasn.com/?ref=ABC");
assert.equal(go("https://www.ayoasn.com//evil.com"), "https://ayoasn.com//evil.com");
console.log("  ✓ www dialihkan ke domain utama, alamat dan parameternya tetap");
assert.equal(go("https://ayoasn.com/?code=abc"), "/auth/callback?code=abc");
assert.equal(go("https://www.ayoasn.com/?code=abc"), "https://ayoasn.com/auth/callback?code=abc");
assert.equal(go("https://ayoasn.com/?error=access_denied&error_description=x"), "/auth/callback?error=access_denied&error_description=x");
console.log("  ✓ hasil login yang jatuh ke beranda diteruskan ke /auth/callback");
for (const u of ["https://ayoasn.com/", "https://ayoasn.com/?ref=ABC", "https://ayoasn.com/auth/callback?code=abc", "https://game.ayoasn.com/", "http://localhost:3000/login"]) assert.equal(go(u), null);
assert.equal(go("https://www.ayoasn.com/login", "POST"), null);
console.log("  ✓ permintaan lain tidak disentuh");
console.log("\nSemua uji login lulus.");
