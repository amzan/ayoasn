/**
 * Tujuan pengalihan sebelum halaman dibuka, atau null bila tidak perlu.
 * - www dialihkan ke domain utama: hanya domain utama yang terdaftar di Redirect URLs Supabase, jadi login yang
 *   dimulai dari www dikembalikan ke beranda tanpa pernah selesai.
 * - Hasil login yang tetap jatuh ke beranda (Supabase memakai Site URL) diteruskan ke /auth/callback.
 */
export function loginRedirect(siteUrl: string, req: { method: string; host: string | null; pathname: string; params: URLSearchParams }) {
  if (req.method !== "GET" && req.method !== "HEAD") return null;
  const site = new URL(siteUrl);
  const isWww = req.host?.toLowerCase().split(":")[0] === `www.${site.hostname}`;
  const isStray = req.pathname === "/" && (req.params.has("code") || req.params.has("error_description"));
  if (!isWww && !isStray) return null;
  const query = req.params.toString();
  return {
    origin: isWww ? site.origin : null,
    pathname: isStray ? "/auth/callback" : req.pathname,
    search: query && `?${query}`,
  };
}
