"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import type { ActionResult } from "@/lib/admin/types";
import { buttonClass } from "./ui";

/** Tombol untuk aksi satu klik (hapus, naik/turun, aktifkan) dengan konfirmasi opsional. */
export function ActionButton({
  action,
  children,
  confirmMessage,
  variant = "ghost",
  className = "",
  title,
  disabled,
}: {
  action: () => Promise<ActionResult<unknown>>;
  children: React.ReactNode;
  confirmMessage?: string;
  variant?: keyof typeof buttonClass;
  className?: string;
  title?: string;
  disabled?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      disabled={disabled || pending}
      aria-busy={pending}
      className={`${buttonClass[variant]} ${pending ? "opacity-50" : ""} ${className}`}
      onClick={() => {
        if (confirmMessage && !window.confirm(confirmMessage)) return;
        startTransition(async () => {
          try {
            const res = await action();
            if (!res.ok) window.alert(res.error);
            else if (res.redirectTo) router.push(res.redirectTo);
          } catch {
            window.alert("Gagal terhubung ke server. Periksa koneksi lalu coba lagi.");
          }
        });
      }}
    >
      {children}
    </button>
  );
}
