"use client";

import { useEffect, useState } from "react";
import { withRef } from "@/lib/affiliate";
import { createClient } from "@/lib/supabase/client";

/**
 * Bagikan / salin tautan. Bila pengguna login, kode affiliate-nya otomatis ditempel (?ref=KODE),
 * sehingga halaman tetap statis dan kode diambil di browser.
 */
export function ShareButton({
  path,
  title,
  label = "Bagikan",
  copyOnly = false,
  className = "",
}: {
  /** Path halaman yang dibagikan, mis. "/tryout/skd-1". Default: halaman saat ini. */
  path?: string;
  title?: string;
  label?: string;
  copyOnly?: boolean;
  className?: string;
}) {
  const [code, setCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    const supabase = createClient();
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (!session) return;
      const { data } = await supabase.from("profiles").select("affiliate_code").eq("id", session.user.id).maybeSingle();
      if (active) setCode((data?.affiliate_code as string | undefined) ?? null);
    });
    return () => {
      active = false;
    };
  }, []);

  async function onClick() {
    const url = withRef(new URL(path ?? window.location.pathname, window.location.origin).href, code);
    if (!copyOnly && typeof navigator.share === "function") {
      try {
        await navigator.share({ title: title ?? document.title, url });
        return;
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("Salin tautan ini:", url);
    }
  }

  return (
    <button type="button" onClick={onClick} className={className}>
      {copied ? "Tautan disalin ✓" : label}
    </button>
  );
}
