// Affiliate: kode dari tautan ?ref=KODE disimpan di cookie agar pendaftaran tetap mulus.
// Cookie sengaja tidak httpOnly: form daftar email membacanya dan mengirimkannya sebagai metadata.

export const REF_PARAM = "ref";
export const REF_COOKIE = "ayo_ref";
export const REF_MAX_AGE = 60 * 60 * 24 * 30; // 30 hari, klik terakhir yang berlaku

const REF_PATTERN = /^[A-Za-z0-9]{4,16}$/;

/** Kode affiliate yang formatnya valid (huruf besar), atau null. */
export function normalizeRef(value: string | null | undefined): string | null {
  const v = value?.trim();
  return v && REF_PATTERN.test(v) ? v.toUpperCase() : null;
}

/** Tempelkan ?ref=KODE pada URL (absolut atau path), mengganti ref lama bila ada. */
export function withRef(url: string, code: string | null | undefined): string {
  if (!code) return url;
  const u = new URL(url, "http://x");
  u.searchParams.set(REF_PARAM, code);
  return url.startsWith("/") ? `${u.pathname}${u.search}${u.hash}` : u.href;
}

/** Baca kode dari cookie di browser. */
export function readRefCookie(): string | null {
  if (typeof document === "undefined") return null;
  const m = document.cookie.match(new RegExp(`(?:^|; )${REF_COOKIE}=([^;]*)`));
  return m ? normalizeRef(decodeURIComponent(m[1])) : null;
}
