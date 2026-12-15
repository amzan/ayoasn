import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { PopupForm } from "@/components/admin/PopupForm";
import { PageHeader } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/auth";
import type { AdminPopup } from "@/lib/popups";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Ubah pop up" };

export default async function EditPopupPage({ params }: PageProps<"/admin/popup/[id]">) {
  await requireAdmin();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const supabase = await createClient();
  const { data } = await supabase.from("popups").select("*").eq("id", id).maybeSingle();
  if (!data) notFound();
  return (
    <>
      <PageHeader title="Ubah pop up" back={{ href: "/admin/popup", label: "Iklan Pop Up" }} />
      <PopupForm key={id} initial={data as AdminPopup} />
    </>
  );
}
