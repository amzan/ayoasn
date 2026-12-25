import { createServerClient, DEFAULT_COOKIE_OPTIONS } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { normalizeRef, REF_COOKIE, REF_MAX_AGE, REF_PARAM } from "@/lib/affiliate";
import { AUTH_COOKIE_OPTIONS, isSupabaseConfigured, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/lib/env";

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

  const moveOldSession = takeOldSession(request);
  let response = NextResponse.next({ request });

  const supabase = createServerClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    cookieOptions: AUTH_COOKIE_OPTIONS,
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

  moveOldSession(response);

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

/**
 * Sesi dari sebelum cookie bersama dipasang: pindahkan ke nama & domain baru agar pengguna tidak perlu login ulang.
 * Request diubah di sini; fungsi yang dikembalikan menulis perubahan yang sama ke browser.
 */
function takeOldSession(request: NextRequest): (response: NextResponse) => void {
  if (!AUTH_COOKIE_OPTIONS) return () => {};
  const { name: newName, domain } = AUTH_COOKIE_OPTIONS;
  const oldName = `sb-${new URL(SUPABASE_URL).hostname.split(".")[0]}-auth-token`; // nama bawaan supabase-js
  const cookies = request.cookies.getAll();
  const old = cookies.filter((c) => c.name.startsWith(oldName));
  // Sesi baru sudah ada: yang lama cukup dihapus.
  const moved = cookies.some((c) => c.name.startsWith(newName))
    ? []
    : old.map((c) => ({ name: newName + c.name.slice(oldName.length), value: c.value }));

  old.forEach((c) => request.cookies.delete(c.name));
  moved.forEach((c) => request.cookies.set(c.name, c.value));

  return (response) => {
    old.forEach((c) => response.cookies.set(c.name, "", { path: "/", maxAge: 0 }));
    // Yang sudah ditulis Supabase (token baru saja disegarkan) jangan ditimpa nilai lama.
    moved
      .filter((c) => !response.cookies.has(c.name))
      .forEach((c) => response.cookies.set(c.name, c.value, { ...DEFAULT_COOKIE_OPTIONS, domain }));
  };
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
