"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/admin", label: "Statistik", exact: true },
  { href: "/admin/soal", label: "Bank Soal" },
  { href: "/admin/import", label: "Import" },
  { href: "/admin/paket", label: "Paket" },
  { href: "/admin/bundel", label: "Paket Bundel" },
  { href: "/admin/flash-sale", label: "Flash Sale" },
  { href: "/admin/voucher", label: "Voucher" },
  { href: "/admin/game", label: "Meowi Quest" },
  { href: "/admin/toakbar", label: "Tryout Akbar" },
  { href: "/admin/email", label: "Kirim Email" },
  { href: "/admin/popup", label: "Iklan Pop Up" },
  { href: "/admin/transaksi", label: "Transaksi" },
  { href: "/admin/affiliate", label: "Affiliate" },
  { href: "/admin/artikel", label: "Artikel" },
  { href: "/admin/seo", label: "SEO" },
  { href: "/admin/sosial", label: "Media Sosial" },
  { href: "/admin/kategori", label: "Kategori" },
  { href: "/admin/topik", label: "Sub-materi" },
  { href: "/admin/pengguna", label: "Pengguna & Akses" },
];

export function AdminNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Menu admin" className="-mx-4 mb-6 overflow-x-auto px-4">
      <ul className="flex min-w-max gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
        {LINKS.map((l) => {
          const active = l.exact ? pathname === l.href : pathname === l.href || pathname.startsWith(`${l.href}/`);
          return (
            <li key={l.href}>
              <Link
                href={l.href}
                aria-current={active ? "page" : undefined}
                className={`block rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap ${
                  active ? "bg-brand-600 text-white" : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                {l.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
