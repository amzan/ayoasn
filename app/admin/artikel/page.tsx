import type { Metadata } from "next";
import Link from "next/link";
import {
  Badge,
  buttonClass,
  EmptyState,
  formatDate,
  Notice,
  PageHeader,
} from "@/components/admin/ui";
import { param } from "@/lib/admin/queries";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { refreshPublicPages } from "../_actions/articles";

export const metadata: Metadata = { title: "Artikel" };

export default async function AdminArticlesPage({
  searchParams,
}: PageProps<"/admin/artikel">) {
  await requireAdmin();
  const sp = await searchParams;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("articles")
    .select("id, slug, title, published_at, updated_at")
    .order("updated_at", { ascending: false });
  const articles = (data ?? []) as {
    id: string;
    slug: string;
    title: string;
    published_at: string | null;
    updated_at: string;
  }[];

  return (
    <>
      <PageHeader
        title="Artikel"
        description="Artikel terbit tampil di ayoasn.com/artikel dan masuk sitemap untuk Google."
        actions={
          <div className="flex flex-wrap gap-2">
            <form action={refreshPublicPages}>
              <button
                type="submit"
                className={buttonClass.secondary}
                title="Muat ulang /artikel, /tryout, dan sitemap"
              >
                ↻ Refresh halaman publik
              </button>
            </form>
            <Link href="/admin/artikel/baru" className={buttonClass.primary}>
              + Artikel baru
            </Link>
          </div>
        }
      />
      {param(sp.refreshed) && (
        <div className="mb-4">
          <Notice tone="success">
            Halaman publik diperbarui. Perubahan langsung tampil di /artikel,
            /tryout, dan sitemap.
          </Notice>
        </div>
      )}
      {param(sp.deleted) && (
        <div className="mb-4">
          <Notice tone="success">Artikel dihapus.</Notice>
        </div>
      )}
      {error && <Notice tone="error">Gagal memuat artikel.</Notice>}
      {!error && articles.length === 0 && (
        <EmptyState>Belum ada artikel.</EmptyState>
      )}
      <ul className="divide-y rounded-2xl border border-slate-200 bg-white shadow-sm">
        {articles.map((a) => (
          <li
            key={a.id}
            className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm"
          >
            <div className="min-w-0 flex-1">
              <Link
                href={`/admin/artikel/${a.id}`}
                className="font-semibold text-slate-900 hover:text-brand-600"
              >
                {a.title}
              </Link>
              <p className="truncate text-xs text-slate-500">
                /artikel/{a.slug} · diubah {formatDate(a.updated_at, true)}
              </p>
            </div>
            {a.published_at ? (
              <Badge tone="green">Terbit {formatDate(a.published_at)}</Badge>
            ) : (
              <Badge>Draf</Badge>
            )}
            {a.published_at && (
              <Link
                href={`/artikel/${a.slug}`}
                target="_blank"
                className="text-brand-600 hover:underline"
              >
                Lihat
              </Link>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
