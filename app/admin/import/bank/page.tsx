import type { Metadata } from "next";
import { BankReplaceForm } from "@/components/admin/BankReplaceForm";
import { TryoutHoldBanner } from "@/components/admin/TryoutHoldBanner";
import { buttonClass, Card, PageHeader } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/auth";
import { isTryoutOnHold } from "@/lib/tryout-hold";

export const metadata: Metadata = { title: "Unduh & Ganti Bank Soal" };

export default async function BankPage() {
  await requireAdmin();
  const onHold = await isTryoutOnHold();

  return (
    <>
      <PageHeader
        title="Unduh & Ganti Bank Soal"
        description="Unduh semua soal beserta nama paketnya, revisi di Excel, lalu unggah kembali untuk menggantikan soal lama."
        back={{ href: "/admin/import", label: "Import Soal" }}
      />

      <Card className="mb-6">
        <h2 className="font-semibold">1. Unduh bank soal</h2>
        <p className="mt-1 text-sm text-slate-600">
          Satu baris per soal, dengan kolom seperti template import ditambah <strong>paket</strong>, kesulitan, status, dan id_soal.
          Simpan satu salinan yang tidak diubah sebagai cadangan. Jangan mengubah kolom <strong>id_soal</strong>; kosongkan hanya untuk
          soal baru. Gambar soal ikut di dalam file. Aturan lengkapnya ada di sheet <em>Petunjuk</em>.
        </p>
        <a href="/admin/import/bank/unduh" className={`${buttonClass.secondary} mt-3`} download>
          Unduh semua soal (.xlsx)
        </a>
      </Card>

      <h2 className="mb-3 font-semibold">2. Unggah hasil revisi</h2>
      <TryoutHoldBanner onHold={onHold} />
      <BankReplaceForm />
    </>
  );
}
