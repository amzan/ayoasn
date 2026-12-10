"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

// Layar ujian, panel admin, dan form login tidak boleh terganggu navigasi.
const HIDDEN_PATHS = ["/ujian", "/admin", "/login", "/mfa", "/atur-password"];

// `match`: awalan rute yang menyalakan menu ini. Urutan penting: yang pertama cocok menang.
const ITEMS = [
  { href: "/", label: "Beranda", match: [], icon: "M3 11.5 12 4l9 7.5M5.5 9.5V20h13V9.5M10 20v-5.5h4V20" },
  {
    href: "/dashboard/katalog",
    label: "Tryout",
    match: ["/dashboard/katalog", "/tryout", "/peringkat"],
    icon: "M9 4h6v3H9zM9 5.5H6V20h12V5.5h-3M9 13l2 2 4-4",
  },
  {
    href: "/dashboard",
    label: "Dashboard",
    match: ["/dashboard", "/hasil", "/bayar"],
    icon: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  },
  { href: "/kisi-kisi", label: "Kisi-kisi", match: ["/kisi-kisi"], icon: "M4 6h1M4 12h1M4 18h1M9 6h11M9 12h11M9 18h11" },
  { href: "/artikel", label: "Artikel", match: ["/artikel"], icon: "M5 4h14v16H5zM8.5 8.5h7M8.5 12h7M8.5 15.5h4" },
];

const under = (pathname: string, prefix: string) => pathname === prefix || pathname.startsWith(`${prefix}/`);

/** Navigasi bawah khusus HP (di bawah breakpoint sm, sama seperti menu burger). */
export function BottomNav() {
  const pathname = usePathname();
  if (HIDDEN_PATHS.some((p) => under(pathname, p))) return null;
  const active = pathname === "/" ? "/" : ITEMS.find((i) => i.match.some((m) => under(pathname, m)))?.href;

  return (
    <>
      {/* Ruang kosong setinggi bar agar ujung halaman tidak tertutup. */}
      <div className="h-16 shrink-0 bg-brand-900 sm:hidden" aria-hidden />
      {/* z-20: di bawah panel menu burger (header z-30). */}
      <nav aria-label="Navigasi bawah" className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white sm:hidden">
        <ul className="grid h-16 grid-cols-5">
          {ITEMS.map((i) => (
            <li key={i.href}>
              <Link
                href={i.href}
                aria-current={active === i.href ? "page" : undefined}
                className={`flex h-full flex-col items-center justify-center gap-1 text-[11px] ${
                  active === i.href ? "font-bold text-brand-600" : "font-medium text-slate-500"
                }`}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="size-6" aria-hidden>
                  <path d={i.icon} />
                </svg>
                {i.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </>
  );
}
