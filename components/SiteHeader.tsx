import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { getSessionUser } from "@/lib/auth";
import { Logo } from "@/components/Logo";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4">
        <Logo className="h-7 w-auto sm:h-8" />
        <nav className="flex items-center gap-2 text-sm font-medium">
          <Link href="/kisi-kisi" className="rounded-lg px-2 py-2 text-slate-600 hover:bg-slate-100 sm:px-3">
            Kisi-kisi
          </Link>
          <Link href="/formasi" className="rounded-lg px-2 py-2 text-slate-600 hover:bg-slate-100 sm:px-3">
            Formasi
          </Link>
          {/* disembunyikan di HP agar header muat; tetap bisa dibuka dari tautan footer */}
          <Link
            href="/artikel"
            className="hidden rounded-lg px-2 py-2 text-slate-600 hover:bg-slate-100 sm:inline-block sm:px-3"
          >
            Artikel
          </Link>
          <Link
            href="/formasi#jadwal"
            className="hidden rounded-lg px-2 py-2 text-slate-600 hover:bg-slate-100 sm:inline-block sm:px-3"
          >
            Jadwal
          </Link>
          <Suspense fallback={<div className="h-9 w-20 animate-pulse rounded-lg bg-slate-100" />}>
            <UserMenu />
          </Suspense>
        </nav>
      </div>
    </header>
  );
}

async function UserMenu() {
  const user = await getSessionUser();

  if (!user) {
    return (
      <Link href="/login" className="rounded-lg bg-brand-600 px-4 py-2 text-white shadow-sm hover:bg-brand-700">
        Masuk
      </Link>
    );
  }

  return (
    <>
      {user.role === "admin" && (
        <Link href="/admin" className="rounded-lg px-3 py-2 text-slate-600 hover:bg-slate-100">
          Admin
        </Link>
      )}
      <Link
        href="/dashboard"
        className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-slate-700 hover:bg-slate-100"
      >
        {user.avatarUrl ? (
          <Image src={user.avatarUrl} alt="" width={28} height={28} className="size-7 rounded-full object-cover" />
        ) : (
          <span className="grid size-7 place-items-center rounded-full bg-brand-100 text-xs font-bold text-brand-700">
            {user.name.charAt(0).toUpperCase()}
          </span>
        )}
        <span className="hidden max-w-32 truncate sm:inline">{user.name}</span>
      </Link>
    </>
  );
}
