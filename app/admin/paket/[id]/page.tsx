import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionButton } from "@/components/admin/ActionButton";
import { PackageForm, type PackageFormValue } from "@/components/admin/PackageForm";
import { buttonClass, Card, PageHeader } from "@/components/admin/ui";
import { packageFormOptions } from "@/lib/admin/package-queries";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { deletePackage } from "../../_actions/packages";

export const metadata: Metadata = { title: "Ubah Paket" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function EditPackagePage({ params }: PageProps<"/admin/paket/[id]">) {
  await requireAdmin();
  const { id } = await params;
  if (!UUID.test(id)) notFound();

  const supabase = await createClient();
  const [{ data }, options, { count: attempts }] = await Promise.all([
    supabase
      .from("packages")
      .select(
        "id, category_id, title, slug, description, difficulty, duration_minutes, is_premium, price, shuffle_questions, shuffle_options, passing_total, is_published, is_practice, package_sections(subtest, sort_order, question_count, passing_grade, correct_points)",
      )
      .eq("id", id)
      .maybeSingle(),
    packageFormOptions(supabase),
    supabase.from("attempts").select("id", { count: "exact", head: true }).eq("package_id", id),
  ]);
  if (!data) notFound();

  const pkg = data as unknown as Omit<PackageFormValue, "sections"> & {
    id: string;
    package_sections: (PackageFormValue["sections"][number] & { sort_order: number })[];
  };
  const initial: PackageFormValue = {
    ...pkg,
    sections: [...pkg.package_sections].sort((a, b) => a.sort_order - b.sort_order),
  };
  const used = (attempts ?? 0) > 0;

  return (
    <>
      <PageHeader
        title={pkg.title}
        back={{ href: "/admin/paket", label: "Paket" }}
        actions={
          <Link href={`/admin/paket/${pkg.id}/soal`} className={buttonClass.secondary}>
            Atur soal →
          </Link>
        }
      />
      <PackageForm key={JSON.stringify(initial)} packageId={pkg.id} initial={initial} {...options} />

      <Card className="mt-8 border-red-100">
        <h2 className="font-semibold text-red-700">Hapus paket</h2>
        <p className="mt-1 text-sm text-slate-600">
          {used
            ? `Paket ini sudah dikerjakan ${attempts} kali, jadi tidak bisa dihapus agar riwayat peserta tetap utuh. Jadikan draf untuk menyembunyikannya.`
            : "Soal di bank soal tidak ikut terhapus."}
        </p>
        <ActionButton
          action={deletePackage.bind(null, pkg.id)}
          variant="danger"
          className="mt-3"
          disabled={used}
          confirmMessage={`Hapus paket "${pkg.title}" secara permanen?`}
        >
          Hapus paket
        </ActionButton>
      </Card>
    </>
  );
}
