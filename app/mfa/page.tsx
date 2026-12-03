import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { MfaForm } from "@/components/auth/MfaForm";
import { Logo } from "@/components/Logo";
import { requireUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Verifikasi Dua Langkah", robots: { index: false, follow: false } };

// Admin wajib lolos TOTP (sesi aal2) sebelum masuk panel admin.
export default function MfaPage() {
  return (
    <main className="flex flex-1 items-center justify-center bg-gradient-to-b from-brand-50 to-slate-50 px-4 py-12">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="mb-6 flex justify-center">
          <Logo className="h-10 w-auto" />
        </div>
        <h1 className="text-center text-xl font-bold text-slate-900">Verifikasi dua langkah</h1>
        <p className="mt-1 mb-6 text-center text-sm text-slate-500">Wajib untuk akun admin.</p>
        <Suspense fallback={<div className="h-40 animate-pulse rounded-xl bg-slate-100" />}>
          <Gate />
        </Suspense>
      </div>
    </main>
  );
}

async function Gate() {
  const user = await requireUser("/mfa");
  if (user.role !== "admin") notFound();
  if (user.aal === "aal2") redirect("/admin");
  return <MfaForm />;
}
