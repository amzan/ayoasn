import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { TryoutCard, type TryoutCardPackage } from "@/components/TryoutCard";
import { requireUser } from "@/lib/auth";
import { messageForCode } from "@/lib/errors";
import { getFlashSaleSettings, resolveActiveFlashSale } from "@/lib/flash-sale";
import { getBundle } from "@/lib/payments";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Katalog Tryout", robots: { index: false, follow: true } };

export default function CatalogPage({ searchParams }: PageProps<"/dashboard/katalog">) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
        <Link href="/dashboard" className="text-sm font-medium text-brand-600 hover:underline">
          ← Dashboard
        </Link>
        <h1 className="mt-2 text-xl font-bold">Katalog Tryout</h1>
        <p className="mb-4 text-sm text-slate-500">Semua paket tryout, dari yang terbaru.</p>
        <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-white" />}>
          <Catalog searchParams={searchParams} />
        </Suspense>
      </main>
      <SiteFooter />
    </>
  );
}

async function Catalog({ searchParams }: { searchParams: PageProps<"/dashboard/katalog">["searchParams"] }) {
  const user = await requireUser("/dashboard/katalog");
  const { error } = await searchParams;
  const supabase = await createClient();
  const [{ data: pkgs }, { data: access }, bundle, flashSettings] = await Promise.all([
    supabase
      .from("packages")
      .select("id, slug, title, is_premium, price, duration_minutes, package_sections(question_count)")
      .eq("is_published", true)
      .eq("is_practice", false)
      .eq("is_event", false) // paket acara hanya lewat halaman acara (/toakbar)
      .order("created_at", { ascending: false }),
    supabase
      .from("package_access")
      .select("package_id")
      .eq("user_id", user.id)
      .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`),
    getBundle(supabase),
    getFlashSaleSettings(),
  ]);
  const discountPercent = resolveActiveFlashSale(flashSettings)?.discountPercent ?? 0;
  const owned = new Set((access ?? []).map((a) => a.package_id as string));
  const packages = (pkgs ?? []) as TryoutCardPackage[];

  return (
    <>
      {typeof error === "string" && (
        <p role="alert" className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {messageForCode(error)}
        </p>
      )}
      {packages.length === 0 ? (
        <p className="text-sm text-slate-500">Belum ada paket yang terbit.</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {packages.map((p) => (
            <TryoutCard
              key={p.id}
              p={p}
              locked={p.is_premium && user.role !== "admin" && !owned.has(p.id)}
              bundle={bundle}
              discountPercent={discountPercent}
              back="/dashboard/katalog"
            />
          ))}
        </ul>
      )}
    </>
  );
}
