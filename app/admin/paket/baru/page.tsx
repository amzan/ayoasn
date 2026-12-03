import type { Metadata } from "next";
import { PackageForm } from "@/components/admin/PackageForm";
import { PageHeader } from "@/components/admin/ui";
import { packageFormOptions } from "@/lib/admin/package-queries";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Paket Baru" };

export default async function NewPackagePage() {
  await requireAdmin();
  const { categories, presets } = await packageFormOptions(await createClient());
  return (
    <>
      <PageHeader
        title="Paket Baru"
        description="Simpan sebagai draf dulu, lalu pasang soal. Paket bisa diterbitkan setelah soalnya lengkap."
        back={{ href: "/admin/paket", label: "Paket" }}
      />
      <PackageForm packageId={null} categories={categories} presets={presets} />
    </>
  );
}
