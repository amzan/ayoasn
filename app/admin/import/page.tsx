import type { Metadata } from "next";
import Link from "next/link";
import { ImportForm } from "@/components/admin/ImportForm";
import { buttonClass, Card, PageHeader } from "@/components/admin/ui";
import { listPackagesBrief } from "@/lib/admin/queries";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Import Soal" };

export default async function ImportPage() {
  await requireAdmin();
  const packages = await listPackagesBrief(await createClient());

  return (
    <>
      <PageHeader
        title="Import Soal"
        description="Tambahkan banyak soal sekaligus dari Excel (.xlsx) atau CSV."
        actions={
          <Link href="/admin/import/bank" className={buttonClass.secondary}>
            Unduh & ganti bank soal
          </Link>
        }
      />

      <Card className="mb-6">
        <h2 className="font-semibold">1. Unduh template</h2>
        <p className="mt-1 text-sm text-slate-600">
          Template berisi satu contoh soal untuk tiap subtes dan sheet <em>Petunjuk</em>, dengan kolom yang sama seperti file
          unduhan bank soal. Isi kolom <code className="rounded bg-slate-100 px-1">paket</code> dengan nama dari sheet{" "}
          <em>Daftar Paket</em> untuk langsung memasang soal, dan biarkan{" "}
          <code className="rounded bg-slate-100 px-1">id_soal</code> kosong. Untuk TWK/TIU isi kolom{" "}
          <code className="rounded bg-slate-100 px-1">kunci</code> (A–E); untuk TKP isi{" "}
          <code className="rounded bg-slate-100 px-1">bobot_a</code> … <code className="rounded bg-slate-100 px-1">bobot_e</code>{" "}
          (1–5, minimal satu bernilai 5). Gambar PNG/JPG boleh ditempel langsung di sel{" "}
          <code className="rounded bg-slate-100 px-1">gambar</code> (soal) atau{" "}
          <code className="rounded bg-slate-100 px-1">gambar_a</code> … <code className="rounded bg-slate-100 px-1">gambar_e</code>{" "}
          (opsi) pada file Excel, maks. 2 MB per gambar.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <a href="/admin/import/template?format=xlsx" className={buttonClass.secondary} download>
            Template Excel (.xlsx)
          </a>
          <a href="/admin/import/template?format=csv" className={buttonClass.secondary} download>
            Template CSV
          </a>
        </div>
      </Card>

      <h2 className="mb-3 font-semibold">2. Unggah &amp; periksa</h2>
      <ImportForm packages={packages} />
    </>
  );
}
