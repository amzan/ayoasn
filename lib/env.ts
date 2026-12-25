// Variabel lingkungan Supabase. Mendukung kunci baru (publishable) maupun anon key lama.
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_PUBLISHABLE_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY);

/**
 * Domain cookie login bersama, mis. ".ayoasn.com", agar sesi terbaca di game.ayoasn.com. Kosong = hanya domain ini.
 * Namanya dibedakan dari cookie lama: dua cookie senama beda domain akan bentrok. Harus sama dengan di game
 * (server/auth/session.ts). Sesi lama dipindahkan oleh lib/supabase/proxy.ts.
 */
const COOKIE_DOMAIN = process.env.NEXT_PUBLIC_COOKIE_DOMAIN;
export const AUTH_COOKIE_OPTIONS = COOKIE_DOMAIN ? { name: "ayoasn-auth", domain: COOKIE_DOMAIN } : undefined;

// Kosong = CAPTCHA mati (pengembangan). Jika CAPTCHA diaktifkan di Supabase, ini wajib diisi.
export const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";

/** Domain publik untuk URL absolut (canonical, sitemap, Open Graph). */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://ayoasn.com").replace(/\/$/, "");

/** Alamat game Meowi Quest, tujuan rute /game. */
export const GAME_URL = process.env.NEXT_PUBLIC_GAME_URL || "https://game.ayoasn.com";
