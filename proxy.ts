import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    // Semua rute kecuali aset statis, gambar, & webhook (tanpa sesi).
    "/((?!api/mayar/|_next/static|_next/image|favicon.ico|icon.png|brand/|pwa/|sw.js|offline.html|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
