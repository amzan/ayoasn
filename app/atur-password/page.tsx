import type { Metadata } from "next";
import { Suspense } from "react";
import { SetPasswordForm } from "@/components/auth/SetPasswordForm";
import { Logo } from "@/components/Logo";
import { requireUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Atur Password", robots: { index: false, follow: false } };

// Tujuan tautan reset password: /auth/callback sudah membuat sesi, di sini password diganti.
export default function SetPasswordPage() {
  return (
    <main className="flex flex-1 items-center justify-center bg-gradient-to-b from-brand-50 to-slate-50 px-4 py-12">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="mb-6 flex justify-center">
          <Logo className="h-10 w-auto" />
        </div>
        <h1 className="text-center text-xl font-bold text-slate-900">Buat password baru</h1>
        <Suspense fallback={<div className="mt-6 h-40 animate-pulse rounded-xl bg-slate-100" />}>
          <Account />
        </Suspense>
      </div>
    </main>
  );
}

async function Account() {
  const user = await requireUser("/atur-password");
  return (
    <>
      <p className="mt-1 mb-6 text-center text-sm text-slate-500">untuk {user.email}</p>
      <SetPasswordForm />
    </>
  );
}
