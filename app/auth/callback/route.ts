import { NextResponse, type NextRequest } from "next/server";
import { normalizeRef, REF_COOKIE } from "@/lib/affiliate";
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
      // Daftar lewat Google dari tautan affiliate: catat perujuk (database hanya menerima untuk akun baru).
      const ref = normalizeRef(request.cookies.get(REF_COOKIE)?.value);
      const response = redirectTo(next);
      if (ref) {
        const { error: refError } = await supabase.rpc("claim_referral", { p_code: ref });
        if (refError) console.error("claim_referral gagal:", refError.message);
        response.cookies.delete(REF_COOKIE);
      }
      return response;
    }
    console.error("Login gagal menukar kode:", error.code ?? error.name, error.message);
  } else {
    console.error("Login kembali tanpa kode:", searchParams.get("error"), searchParams.get("error_description"));
  }

  return redirectTo(`/login?error=auth&next=${encodeURIComponent(next)}`);
}

// Location relatif: di balik proxy (Helipod) origin server adalah 0.0.0.0:3000, bukan domain publik.
function redirectTo(path: string, status = 307) {
  return new NextResponse(null, { status, headers: { Location: path } });
}
