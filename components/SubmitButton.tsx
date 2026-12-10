"use client";

import { useFormStatus } from "react-dom";

/** Tombol kirim form yang terkunci selama Server Action berjalan (mencegah klik ganda). */
export function SubmitButton({
  children,
  pendingText,
  className,
}: {
  children: React.ReactNode;
  pendingText: string;
  className?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={className}>
      {pending ? pendingText : children}
    </button>
  );
}
