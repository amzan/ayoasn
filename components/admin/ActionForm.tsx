"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useState, useTransition } from "react";
import type { ActionResult } from "@/lib/admin/types";
import { buttonClass, Notice } from "./ui";

const PendingContext = createContext(false);

/**
 * Form yang memanggil Server Action tanpa reset otomatis React 19,
 * sehingga isian tidak hilang saat validasi server gagal.
 */
export function ActionForm({
  action,
  children,
  className,
  confirmMessage,
  resetOnSuccess = false,
  showSuccess = true,
}: {
  action: (formData: FormData) => Promise<ActionResult<unknown>>;
  children: React.ReactNode;
  className?: string;
  confirmMessage?: string;
  resetOnSuccess?: boolean;
  showSuccess?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<ActionResult<unknown> | null>(null);

  return (
    <form
      className={className}
      onSubmit={(event) => {
        event.preventDefault();
        if (pending) return;
        if (confirmMessage && !window.confirm(confirmMessage)) return;
        const form = event.currentTarget;
        const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLElement | null;
        const formData = new FormData(form, submitter);
        startTransition(async () => {
          try {
            const res = await action(formData);
            setResult(res);
            if (res.ok) {
              if (resetOnSuccess) form.reset();
              if (res.redirectTo) router.push(res.redirectTo);
            }
          } catch {
            setResult({ ok: false, error: "Gagal terhubung ke server. Periksa koneksi lalu coba lagi." });
          }
        });
      }}
    >
      <PendingContext.Provider value={pending}>{children}</PendingContext.Provider>
      {result && !result.ok && (
        <div className="mt-3">
          <Notice tone="error">{result.error}</Notice>
        </div>
      )}
      {result?.ok && showSuccess && result.message && (
        <div className="mt-3">
          <Notice tone="success">{result.message}</Notice>
        </div>
      )}
    </form>
  );
}

export function SubmitButton({
  children,
  pendingText = "Menyimpan…",
  variant = "primary",
  className = "",
  name,
  value,
}: {
  children: React.ReactNode;
  pendingText?: string;
  variant?: keyof typeof buttonClass;
  className?: string;
  name?: string;
  value?: string;
}) {
  const pending = useContext(PendingContext);
  return (
    <button type="submit" name={name} value={value} disabled={pending} className={`${buttonClass[variant]} ${className}`}>
      {pending ? pendingText : children}
    </button>
  );
}
