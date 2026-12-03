"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";

/** Daftarkan aplikasi authenticator (bila belum) lalu verifikasi kode TOTP 6 digit → sesi aal2. */
export function MfaForm() {
  const router = useRouter();
  const started = useRef(false);
  const [factorId, setFactorId] = useState<string | null>(null);
  const [enroll, setEnroll] = useState<{ qr: string; secret: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (started.current) return; // StrictMode menjalankan efek dua kali; enroll cukup sekali
    started.current = true;
    (async () => {
      const supabase = createClient();
      const { data, error } = await supabase.auth.mfa.listFactors();
      if (error) return setError("Gagal memuat pengaturan keamanan. Muat ulang halaman.");
      if (data.totp[0]) return setFactorId(data.totp[0].id); // sudah terdaftar & terverifikasi

      // Buang pendaftaran yang belum selesai agar nama perangkat tidak bentrok.
      for (const f of data.all.filter((f) => f.status === "unverified")) {
        await supabase.auth.mfa.unenroll({ factorId: f.id });
      }
      const res = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: "AyoASN" });
      if (res.error) return setError("Gagal menyiapkan aplikasi authenticator. Muat ulang halaman.");
      setFactorId(res.data.id);
      // qr_code berisi SVG mentah (ada spasi & baris baru) yang ditolak <Image>; encode ulang.
      const svg = res.data.totp.qr_code.slice(res.data.totp.qr_code.indexOf(",") + 1);
      setEnroll({ qr: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.trim())}`, secret: res.data.totp.secret });
    })();
  }, []);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!factorId) return;
    const code = String(new FormData(e.currentTarget).get("code")).trim();
    setLoading(true);
    setError(null);
    const { error } = await createClient().auth.mfa.challengeAndVerify({ factorId, code });
    if (error) {
      setLoading(false);
      return setError("Kode salah atau sudah kedaluwarsa. Coba kode terbaru di aplikasi.");
    }
    router.replace("/admin");
    router.refresh(); // muat ulang komponen server dengan sesi aal2
  }

  if (!factorId) {
    return error ? (
      <p role="alert" className="text-sm text-red-600">
        {error}
      </p>
    ) : (
      <div className="h-40 animate-pulse rounded-xl bg-slate-100" />
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {enroll ? (
        <div className="space-y-3 text-sm text-slate-600">
          <p>
            1. Pindai kode QR ini dengan aplikasi authenticator (Google Authenticator, Microsoft Authenticator,
            Authy, dsb.).
          </p>
          <Image src={enroll.qr} alt="Kode QR untuk aplikasi authenticator" width={180} height={180} unoptimized className="mx-auto rounded-lg border" />
          <p>
            Tidak bisa memindai? Masukkan kode ini secara manual:
            <code className="mt-1 block rounded bg-slate-100 px-2 py-1 text-center text-xs break-all select-all">
              {enroll.secret}
            </code>
          </p>
          <p>2. Masukkan kode 6 digit yang muncul di aplikasi.</p>
        </div>
      ) : (
        <p className="text-sm text-slate-600">Masukkan kode 6 digit dari aplikasi authenticator-mu.</p>
      )}

      <label className="block text-sm font-medium text-slate-700">
        Kode verifikasi
        <input
          name="code"
          required
          inputMode="numeric"
          pattern="[0-9]{6}"
          maxLength={6}
          autoComplete="one-time-code"
          autoFocus
          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-center text-lg tracking-[0.5em] tabular-nums focus:border-brand-500 focus:ring-2 focus:ring-brand-200 focus:outline-none"
        />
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
        {loading ? "Memverifikasi…" : enroll ? "Aktifkan & lanjutkan" : "Verifikasi"}
      </button>
    </form>
  );
}
