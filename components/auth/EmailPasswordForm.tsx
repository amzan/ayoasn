"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { readRefCookie } from "@/lib/affiliate";
import { TURNSTILE_SITE_KEY } from "@/lib/env";
import { createClient } from "@/lib/supabase/client";
import { Turnstile } from "./Turnstile";

const MESSAGES: Record<string, string> = {
  invalid_credentials: "Email atau password salah.",
  email_not_confirmed: "Email belum dikonfirmasi. Buka tautan yang kami kirim ke emailmu.",
  user_already_exists: "Email ini sudah terdaftar. Silakan masuk.",
  weak_password: "Password terlalu lemah. Gunakan minimal 8 karakter.",
  over_email_send_rate_limit: "Terlalu banyak permintaan. Coba lagi beberapa menit lagi.",
  captcha_failed: "Verifikasi keamanan gagal atau kedaluwarsa. Coba lagi.",
  over_request_rate_limit: "Terlalu banyak percobaan. Coba lagi beberapa menit lagi.",
};

export function EmailPasswordForm({ next, disabled = false }: { next: string; disabled?: boolean }) {
  const router = useRouter();
  const [mode, setMode] = useState<"masuk" | "daftar" | "lupa">("masuk");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaReset, setCaptchaReset] = useState(0);
  const daftar = mode === "daftar";
  const lupa = mode === "lupa";

  function switchMode(m: typeof mode) {
    setMode(m);
    setError(null);
    setInfo(null);
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const email = String(form.get("email")).trim();
    const password = String(form.get("password") ?? "");
    if (TURNSTILE_SITE_KEY && !captchaToken) return setError("Selesaikan verifikasi keamanan terlebih dahulu.");
    setLoading(true);
    setError(null);
    setInfo(null);
    const captcha = captchaToken ?? undefined;
    setCaptchaReset((n) => n + 1); // token sekali pakai

    const supabase = createClient();
    const callback = `${window.location.origin}/auth/callback?next=`;

    if (lupa) {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: callback + encodeURIComponent("/atur-password"),
        captchaToken: captcha,
      });
      setLoading(false);
      if (error) return setError((error.code && MESSAGES[error.code]) || "Gagal mengirim email. Coba lagi.");
      // Pesan sama untuk email terdaftar/tidak, agar daftar akun tidak bisa ditebak.
      return setInfo(`Jika ${email} terdaftar, kami mengirim tautan untuk membuat password baru.`);
    }

    const { data, error } = daftar
      ? await supabase.auth.signUp({
          email,
          password,
          options: {
            // ref: kode affiliate dari tautan yang dibuka sebelumnya (dicatat oleh database).
            data: { full_name: String(form.get("full_name")).trim(), ref: readRefCookie() ?? undefined },
            emailRedirectTo: callback + encodeURIComponent(next),
            captchaToken: captcha,
          },
        })
      : await supabase.auth.signInWithPassword({ email, password, options: { captchaToken: captcha } });

    if (error) {
      setError((error.code && MESSAGES[error.code]) || "Gagal memproses. Periksa data lalu coba lagi.");
      setLoading(false);
      return;
    }
    if (!data.session) {
      // Konfirmasi email aktif: sesi baru ada setelah tautan di email dibuka.
      setInfo(`Kami mengirim tautan konfirmasi ke ${email}. Buka tautan itu untuk menyelesaikan pendaftaran.`);
      setLoading(false);
      return;
    }
    router.replace(next);
    router.refresh(); // muat ulang komponen server dengan cookie sesi baru
  }

  const input =
    "mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:ring-2 focus:ring-brand-200 focus:outline-none";

  return (
    // autocomplete dimatikan agar browser tidak mengisi email/password tersimpan secara otomatis
    // (mis. akun admin di perangkat bersama). "new-password" dipakai karena Chrome mengabaikan "off"
    // pada kolom password; data-1p-ignore/data-lpignore untuk 1Password dan LastPass.
    <form onSubmit={onSubmit} autoComplete="off" className="space-y-3">
      {daftar && (
        <label className="block text-sm font-medium text-slate-700">
          Nama lengkap
          <input name="full_name" required minLength={2} maxLength={80} autoComplete="name" className={input} />
        </label>
      )}
      <label className="block text-sm font-medium text-slate-700">
        Email
        <input
          name="email"
          type="email"
          required
          autoComplete="off"
          data-1p-ignore
          data-lpignore="true"
          className={input}
        />
      </label>
      {!lupa && (
      <label className="block text-sm font-medium text-slate-700">
        <span className="flex justify-between">
          Password
          {mode === "masuk" && (
            <button type="button" onClick={() => switchMode("lupa")} className="font-normal text-brand-600 hover:underline">
              Lupa password?
            </button>
          )}
        </span>
        <input
          name="password"
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          data-1p-ignore
          data-lpignore="true"
          className={input}
        />
      </label>
      )}

      {TURNSTILE_SITE_KEY && <Turnstile onToken={setCaptchaToken} resetSignal={captchaReset} />}

      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      {info && (
        <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          {info}
        </p>
      )}

      <button
        type="submit"
        disabled={disabled || loading}
        className="w-full rounded-xl bg-brand-600 px-4 py-3 font-semibold text-white shadow-sm transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {loading ? "Memproses…" : lupa ? "Kirim tautan reset" : daftar ? "Daftar" : "Masuk"}
      </button>

      <p className="text-center text-sm text-slate-600">
        {mode === "masuk" ? "Belum punya akun?" : daftar ? "Sudah punya akun?" : "Ingat password?"}{" "}
        <button
          type="button"
          onClick={() => switchMode(mode === "masuk" ? "daftar" : "masuk")}
          className="font-semibold text-brand-600 hover:underline"
        >
          {mode === "masuk" ? "Daftar dengan email" : "Masuk"}
        </button>
      </p>
    </form>
  );
}
