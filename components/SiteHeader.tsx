import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { getSessionUser, type SessionUser } from "@/lib/auth";
import { Logo } from "@/components/Logo";
import { MobileMenu } from "@/components/MobileMenu";

const NAV_LINKS = [
  { href: "/kisi-kisi", label: "Kisi-kisi" },
  { href: "/formasi", label: "Formasi" },
  { href: "/artikel", label: "Artikel" },
  { href: "/formasi#jadwal", label: "Jadwal" },
];

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4">
        <Logo className="h-7 w-auto sm:h-8" />

        {/* Desktop */}
        <nav className="hidden items-center gap-2 text-sm font-medium sm:flex">
          {NAV_LINKS.map((l) => (
            <Link key={l.href} href={l.href} className="rounded-lg px-3 py-2 text-slate-600 hover:bg-slate-100">
              {l.label}
            </Link>
          ))}
          <Suspense fallback={<div className="h-9 w-20 animate-pulse rounded-lg bg-slate-100" />}>
            <UserMenu />
          </Suspense>
        </nav>

        {/* HP: semua menu di balik tombol burger */}
        <MobileMenu>
          <nav aria-label="Menu" className="flex flex-col text-base font-medium">
            <Suspense fallback={<div className="mb-2 h-12 animate-pulse rounded-lg bg-slate-100" />}>
              <MobileUserMenu />
            </Suspense>
            {NAV_LINKS.map((l) => (
              <Link key={l.href} href={l.href} className={mobileLink}>
                {l.label}
              </Link>
            ))}
            <Suspense>
              <MobileSignOut />
            </Suspense>
          </nav>
        </MobileMenu>
      </div>
    </header>
  );
}

const mobileLink = "rounded-lg px-3 py-3 text-slate-700 hover:bg-slate-100";

function Avatar({ user }: { user: SessionUser }) {
  return user.avatarUrl ? (
    <Image src={user.avatarUrl} alt="" width={28} height={28} className="size-7 rounded-full object-cover" />
  ) : (
    <span className="grid size-7 place-items-center rounded-full bg-brand-100 text-xs font-bold text-brand-700">
      {user.name.charAt(0).toUpperCase()}
    </span>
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
      <Link href="/dashboard" className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-slate-700 hover:bg-slate-100">
        <Avatar user={user} />
        <span className="max-w-32 truncate">{user.name}</span>
      </Link>
    </>
  );
}

async function MobileUserMenu() {
  const user = await getSessionUser();

  if (!user) {
    return (
      <Link
        href="/login"
        className="mb-2 rounded-lg bg-brand-600 px-4 py-3 text-center font-semibold text-white shadow-sm hover:bg-brand-700"
      >
        Masuk / Daftar
      </Link>
    );
  }

  return (
    <div className="mb-2 border-b border-slate-200 pb-2">
      <div className="flex items-center gap-3 px-3 py-2">
        <Avatar user={user} />
        <div className="min-w-0">
          <p className="truncate font-semibold text-slate-900">{user.name}</p>
          {user.email && <p className="truncate text-xs font-normal text-slate-500">{user.email}</p>}
        </div>
      </div>
      <div className="flex flex-col">
        <Link href="/dashboard" className={mobileLink}>
          Dashboard
        </Link>
        <Link href="/dashboard/affiliate" className={mobileLink}>
          Affiliate
        </Link>
        {user.role === "admin" && (
          <Link href="/admin" className={mobileLink}>
            Admin
          </Link>
        )}
      </div>
    </div>
  );
}

async function MobileSignOut() {
  const user = await getSessionUser();
  if (!user) return null;
  return (
    <form action="/auth/signout" method="post" className="mt-2 border-t border-slate-200 pt-2">
      <button type="submit" className={`${mobileLink} w-full text-left text-red-600`}>
        Keluar
      </button>
    </form>
  );
}
