// File verifikasi Google Search Console. /googleXXXX.html di-rewrite ke sini (next.config.ts);
// hanya nama file yang diatur admin di /admin/seo yang dilayani, selain itu 404.
import { getSeoSettings } from "@/lib/seo-settings";

export async function GET(_req: Request, ctx: RouteContext<"/api/google-verification/[file]">) {
  const { file } = await ctx.params;
  const { seo_google_html_file } = await getSeoSettings();
  if (!seo_google_html_file || file !== seo_google_html_file) {
    return new Response("Not Found", { status: 404 });
  }
  return new Response(`google-site-verification: ${file}`, {
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}
