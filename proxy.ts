import { NextResponse, type NextRequest } from "next/server";
import { SITE_URL } from "@/lib/env";
import { loginRedirect } from "@/lib/login-redirect";
import { maintenanceEnd, maintenanceResponse } from "@/lib/maintenance";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;
  const to = loginRedirect(SITE_URL, {
    method: request.method, host: request.headers.get("host"), pathname, params: searchParams,
  });
  if (to) {
    const url = to.origin ? new URL(to.origin) : request.nextUrl.clone();
    url.pathname = to.pathname;
    url.search = to.search;
    return NextResponse.redirect(url);
  }
  const end = maintenanceEnd(pathname);
  if (end) return maintenanceResponse(end);
  return updateSession(request);
}

export const config = {
  matcher: [
    // Semua rute kecuali aset statis, gambar, & webhook (tanpa sesi).
    "/((?!api/mayar/|_next/static|_next/image|favicon.ico|icon.png|brand/|pwa/|sw.js|offline.html|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
