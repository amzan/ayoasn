import { NextResponse, type NextRequest } from "next/server";
import { safeNextPath } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

// Google → Supabase → di sini dengan ?code=..., ditukar menjadi sesi (cookie).
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const next = safeNextPath(searchParams.get("next"));

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(new URL(next, origin));
    }
  }

  const failUrl = new URL("/login", origin);
  failUrl.searchParams.set("error", "auth");
  failUrl.searchParams.set("next", next);
  return NextResponse.redirect(failUrl);
}
