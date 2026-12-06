import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { normalizeRef, REF_COOKIE, REF_MAX_AGE, REF_PARAM } from "@/lib/affiliate";
import { isSupabaseConfigured, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/lib/env";

/** Rute yang wajib login. Pengecekan peran admin dilakukan di layout /admin. */
const PROTECTED_PREFIXES = ["/dashboard", "/ujian", "/hasil", "/admin", "/atur-password", "/mfa"];

function isProtected(pathname: string) {
  return PROTECTED_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/** Menyegarkan sesi Supabase di setiap request dan mengarahkan tamu ke /login. */
export async function updateSession(request: NextRequest) {
  if (!isSupabaseConfigured) {
    return NextResponse.next({ request });
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers).forEach(([key, value]) => response.headers.set(key, value));
      },
    },
  });

  // Jangan menaruh kode lain di antara createServerClient dan getClaims().
  const { data } = await supabase.auth.getClaims();
  const isLoggedIn = Boolean(data?.claims?.sub);

  const { pathname, search } = request.nextUrl;
  if (!isLoggedIn && isProtected(pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    url.searchParams.set("next", `${pathname}${search}`);
    const redirect = NextResponse.redirect(url);
    response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return rememberRef(request, redirect);
  }

  return rememberRef(request, response);
}

/** Tautan affiliate (?ref=KODE): simpan kodenya untuk pendaftaran berikutnya. */
function rememberRef(request: NextRequest, response: NextResponse) {
  const ref = normalizeRef(request.nextUrl.searchParams.get(REF_PARAM));
  if (ref) {
    response.cookies.set(REF_COOKIE, ref, {
      path: "/",
      maxAge: REF_MAX_AGE,
      sameSite: "lax",
      secure: request.nextUrl.protocol === "https:",
    });
  }
  return response;
}
