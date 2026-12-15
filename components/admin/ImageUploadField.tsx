"use client";

import { useId, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { buttonClass, inputClass } from "./ui";

const BUCKET = "question-images";
const MAX_BYTES = 2 * 1024 * 1024;
const TYPES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
};

/** Unggah gambar ke Supabase Storage (bucket publik, hanya admin bisa menulis) atau tempel URL. */
export function ImageUploadField({
  value,
  onChange,
  label = "Gambar",
  compact = false,
  folder = "soal",
}: {
  value: string;
  onChange: (url: string) => void;
  label?: string;
  compact?: boolean;
  /** Folder di dalam bucket. */
  folder?: string;
}) {
  const inputId = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function upload(file: File) {
    setError(null);
    const ext = TYPES[file.type];
    if (!ext) return setError("Format gambar harus PNG, JPG, WEBP, atau GIF.");
    if (file.size > MAX_BYTES) return setError("Ukuran gambar maksimal 2 MB.");

    setBusy(true);
    try {
      const supabase = createClient();
      const path = `${folder}/${new Date().getFullYear()}/${crypto.randomUUID()}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from(BUCKET)
        .upload(path, file, { contentType: file.type, cacheControl: "31536000", upsert: false });
      if (upErr) {
        setError("Gagal mengunggah gambar. Pastikan Anda masih login sebagai admin.");
        return;
      }
      onChange(supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl);
    } finally {
      setBusy(false);
    }
  }

  if (value) {
    return (
      <div className="flex items-start gap-3">
        {/* URL bebas (Storage atau tautan luar), jadi memakai <img> biasa. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={value}
          alt={`Pratinjau ${label.toLowerCase()}`}
          className={`${compact ? "max-h-24" : "max-h-48"} max-w-full rounded-lg border border-slate-200 bg-white object-contain`}
        />
        <button type="button" className={buttonClass.ghost} onClick={() => onChange("")}>
          Hapus gambar
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={inputId} className={`${buttonClass.secondary} cursor-pointer ${busy ? "opacity-60" : ""}`}>
          {busy ? "Mengunggah…" : `Unggah ${label.toLowerCase()}`}
        </label>
        <input
          id={inputId}
          type="file"
          accept={Object.keys(TYPES).join(",")}
          className="sr-only"
          disabled={busy}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void upload(file);
          }}
        />
        {!compact && <span className="text-xs text-slate-500">PNG/JPG/WEBP/GIF, maks. 2 MB</span>}
      </div>
      <input
        type="url"
        inputMode="url"
        placeholder="…atau tempel URL gambar (https://)"
        aria-label={`URL ${label.toLowerCase()}`}
        className={inputClass}
        onBlur={(e) => {
          const v = e.target.value.trim();
          if (!v) return;
          if (!/^https?:\/\//i.test(v)) return setError("URL harus diawali http:// atau https://.");
          setError(null);
          onChange(v);
        }}
      />
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}
