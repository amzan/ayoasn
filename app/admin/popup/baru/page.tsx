import type { Metadata } from "next";
import { PopupForm } from "@/components/admin/PopupForm";
import { PageHeader } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/auth";

export const metadata: Metadata = { title: "Pop up baru" };

export default async function NewPopupPage() {
  await requireAdmin();
  return (
    <>
      <PageHeader title="Pop up baru" back={{ href: "/admin/popup", label: "Iklan Pop Up" }} />
      <PopupForm />
    </>
  );
}
