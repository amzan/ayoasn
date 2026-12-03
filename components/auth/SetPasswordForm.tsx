"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

export function SetPasswordForm() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const password = String(form.get("password"));
    if (password !== String(form.get("confirm"))) return setError("Konfirmasi password tidak sama.");

    setLoading(true);
    setError(null);
    const { error } = await createClient().auth.updateUser({ password });
    if (error) {
      setLoading(false);
      return setError(
        error.code === "same_password"
          ? "Password baru harus berbeda dari password lama."
          : error.code === "weak_password"
            ? "Password terlalu lemah. Gunakan minimal 8 karakter."
            : "Gagal menyimpan password. Minta tautan reset baru lalu coba lagi.",
      );
    }
    router.replace("/dashboard");
    router.refresh(); // muat ulang komponen server dengan cookie sesi baru
  }

  const input =
    "mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:ring-2 focus:ring-brand-200 focus:outline-none";

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <label className="block text-sm font-medium text-slate-700">
        Password baru
        <input name="password" type="password" required minLength={8} autoComplete="new-password" className={input} />
      </label>
      <label className="block text-sm font-medium text-slate-700">
        Ulangi password baru
        <input name="confirm" type="password" required minLength={8} autoComplete="new-password" className={input} />
      </label>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={loading}
        className="w-full rounded-xl bg-brand-600 px-4 py-3 font-semibold text-white shadow-sm transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {loading ? "Menyimpan…" : "Simpan password"}
      </button>
    </form>
  );
}
