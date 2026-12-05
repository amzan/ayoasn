import type { Metadata } from "next";
import { ArticleForm } from "@/components/admin/ArticleForm";
import { PageHeader } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/auth";

export const metadata: Metadata = { title: "Artikel baru" };

export default async function NewArticlePage() {
  await requireAdmin();
  return (
    <>
      <PageHeader title="Artikel baru" back={{ href: "/admin/artikel", label: "Artikel" }} />
      <ArticleForm />
    </>
  );
}
