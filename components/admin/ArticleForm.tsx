"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteArticle, saveArticle } from "@/app/admin/_actions/articles";
import { slugify } from "@/lib/admin/slug";
import { ImageUploadField } from "./ImageUploadField";
import { buttonClass, Card, Field, inputClass, Notice } from "./ui";

export interface ArticleInitial {
  id: string;
  title: string;
  slug: string;
  excerpt: string | null;
  cover_url: string | null;
  body: string;
  published_at: string | null;
}

export function ArticleForm({ initial }: { initial?: ArticleInitial }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [title, setTitle] = useState(initial?.title ?? "");
  const [slug, setSlug] = useState(initial?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(Boolean(initial));
  const [excerpt, setExcerpt] = useState(initial?.excerpt ?? "");
  const [cover, setCover] = useState(initial?.cover_url ?? "");
  const [body, setBody] = useState(initial?.body ?? "");
  const [publish, setPublish] = useState(Boolean(initial?.published_at));

  function run(action: () => Promise<{ ok: boolean; error?: string; message?: string; redirectTo?: string }>) {
    setResult(null);
    startTransition(async () => {
      try {
        const res = await action();
        if (!res.ok) return setResult({ ok: false, text: res.error ?? "Gagal menyimpan." });
        if (res.redirectTo) return router.push(res.redirectTo);
        setResult({ ok: true, text: res.message ?? "Tersimpan." });
      } catch {
        setResult({ ok: false, text: "Gagal terhubung ke server. Periksa koneksi lalu coba lagi." });
      }
    });
  }

  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        run(() =>
          saveArticle(initial?.id ?? null, {
            title,
            slug: slug || slugify(title),
            excerpt,
            cover_url: cover,
            body,
            publish,
          }),
        );
      }}
    >
      <Card className="space-y-4">
        <Field label="Judul" htmlFor="title" hint="Pakai kata kunci yang dicari, mis. “Tips Lolos TIU SKD CPNS 2026”.">
          <input
            id="title"
            required
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              if (!slugTouched) setSlug(slugify(e.target.value));
            }}
            className={inputClass}
          />
        </Field>
        <Field label="Slug (alamat)" htmlFor="slug" hint={`ayoasn.com/artikel/${slug || "…"}`}>
          <input
            id="slug"
            required
            value={slug}
            onChange={(e) => {
              setSlugTouched(true);
              setSlug(e.target.value);
            }}
            className={inputClass}
          />
        </Field>
        <Field label="Ringkasan" htmlFor="excerpt" hint={`Tampil di daftar artikel & hasil Google. ${excerpt.length}/300, ideal 120–155.`}>
          <textarea id="excerpt" rows={2} maxLength={300} value={excerpt} onChange={(e) => setExcerpt(e.target.value)} className={inputClass} />
        </Field>
        <ImageUploadField value={cover} onChange={setCover} label="Gambar sampul" />
      </Card>

      <Card className="space-y-2">
        <label htmlFor="body" className="block text-sm font-medium text-slate-700">
          Isi artikel (Markdown)
        </label>
        <p className="text-xs text-slate-500">
          <code>## Subjudul</code>, <code>**tebal**</code>, <code>- daftar</code>, <code>[teks](https://tautan)</code>,{" "}
          <code>![keterangan](https://gambar)</code>, dan tabel <code>| a | b |</code>.
        </p>
        <textarea
          id="body"
          required
          rows={22}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          className={`${inputClass} font-mono text-sm`}
        />
      </Card>

      <Card className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" checked={publish} onChange={(e) => setPublish(e.target.checked)} className="size-4 accent-brand-600" />
          Terbitkan (tampil di ayoasn.com/artikel)
        </label>
        <div className="flex flex-wrap gap-2">
          {initial && (
            <button
              type="button"
              disabled={pending}
              className={buttonClass.danger}
              onClick={() => {
                if (window.confirm(`Hapus artikel "${initial.title}"?`)) run(() => deleteArticle(initial.id));
              }}
            >
              Hapus
            </button>
          )}
          <button type="submit" disabled={pending} className={buttonClass.primary}>
            {pending ? "Menyimpan…" : "Simpan"}
          </button>
        </div>
      </Card>
      {result && <Notice tone={result.ok ? "success" : "error"}>{result.text}</Notice>}
    </form>
  );
}
