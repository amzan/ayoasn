import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { EmailPasswordForm } from "@/components/auth/EmailPasswordForm";
import { GoogleSignInButton } from "@/components/auth/GoogleSignInButton";
import { Logo } from "@/components/Logo";
import { getSessionUser, safeNextPath } from "@/lib/auth";
import { isSupabaseConfigured } from "@/lib/env";

export const metadata: Metadata = { title: "Masuk", robots: { index: false, follow: true } };

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main className="flex flex-1 items-center justify-center bg-gradient-to-b from-brand-50 to-slate-50 px-4 py-12">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="mb-6 flex justify-center">
          <Logo className="h-10 w-auto" />
        </div>
        <h1 className="text-center text-xl font-bold text-slate-900">Masuk ke AyoASN</h1>
        <p className="mt-1 mb-6 text-center text-sm text-slate-500">
          Simpan riwayat tryout, lihat pembahasan, dan pantau peringkatmu.
        </p>

        {!isSupabaseConfigured && (
          <p role="alert" className="mb-4 rounded-lg bg-accent-50 px-3 py-2 text-sm text-accent-700">
            Supabase belum dikonfigurasi. Isi <code>.env.local</code> sesuai README.
          </p>
        )}

        <Suspense fallback={<div className="h-12 animate-pulse rounded-xl bg-slate-100" />}>
          <LoginActions searchParams={searchParams} />
        </Suspense>

        <p className="mt-6 text-center text-xs leading-relaxed text-slate-400">
          AyoASN adalah platform latihan mandiri, tidak berafiliasi dengan BKN, dan tidak menjamin kelulusan.
        </p>
      </div>
    </main>
  );
}

async function LoginActions({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const params = await searchParams;
  const next = safeNextPath(params.next);

  if (await getSessionUser()) redirect(next);

  return (
    <>
      {params.error && (
        <p role="alert" className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          Login gagal atau dibatalkan. Silakan coba lagi.
        </p>
      )}
      <GoogleSignInButton next={next} disabled={!isSupabaseConfigured} />
      <div className="my-5 flex items-center gap-3 text-xs text-slate-400">
        <span className="h-px flex-1 bg-slate-200" />
        atau dengan email
        <span className="h-px flex-1 bg-slate-200" />
      </div>
      <EmailPasswordForm next={next} disabled={!isSupabaseConfigured} />
    </>
  );
}
