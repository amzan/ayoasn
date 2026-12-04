import { NextResponse, type NextRequest } from "next/server";
import { safeNextPath } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

// Google → Supabase → di sini dengan ?code=..., ditukar menjadi sesi (cookie).
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const code = searchParams.get("code");
  const next = safeNextPath(searchParams.get("next"));

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return redirectTo(next);
    }
  }

  return redirectTo(`/login?error=auth&next=${encodeURIComponent(next)}`);
}

// Location relatif: di balik proxy (Helipod) origin server adalah 0.0.0.0:3000, bukan domain publik.
function redirectTo(path: string, status = 307) {
  return new NextResponse(null, { status, headers: { Location: path } });
}
