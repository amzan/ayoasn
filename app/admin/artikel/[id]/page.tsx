import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { type ArticleInitial, ArticleForm } from "@/components/admin/ArticleForm";
import { Notice, PageHeader } from "@/components/admin/ui";
import { param } from "@/lib/admin/queries";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Ubah artikel" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function EditArticlePage({ params, searchParams }: PageProps<"/admin/artikel/[id]">) {
  await requireAdmin();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!UUID.test(id)) notFound();
  const supabase = await createClient();
  const { data } = await supabase
    .from("articles")
    .select("id, title, slug, excerpt, cover_url, body, published_at")
    .eq("id", id)
    .maybeSingle();
  if (!data) notFound();
  const article = data as ArticleInitial;

  return (
    <>
      <PageHeader
        title="Ubah artikel"
        back={{ href: "/admin/artikel", label: "Artikel" }}
        actions={
          article.published_at ? (
            <Link href={`/artikel/${article.slug}`} target="_blank" className="text-sm text-brand-600 hover:underline">
              Lihat di situs ↗
            </Link>
          ) : undefined
        }
      />
      {param(sp.created) && (
        <div className="mb-4">
          <Notice tone="success">Artikel dibuat.</Notice>
        </div>
      )}
      <ArticleForm key={article.id} initial={article} />
    </>
  );
}
