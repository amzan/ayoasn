import type { Metadata } from "next";
import Link from "next/link";
import { ActionButton } from "@/components/admin/ActionButton";
import { ClearQuestions } from "@/components/admin/ClearQuestions";
import { isComplete, SectionProgress } from "@/components/admin/SectionProgress";
import { TryoutHoldBanner } from "@/components/admin/TryoutHoldBanner";
import { Badge, buttonClass, EmptyState, Notice, PageHeader } from "@/components/admin/ui";
import { DIFFICULTY_LABEL } from "@/lib/admin/package-input";
import { param } from "@/lib/admin/queries";
import type { AdminPackageSummary } from "@/lib/admin/types";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { isTryoutOnHold } from "@/lib/tryout-hold";
import { setPackagePublished } from "../_actions/packages";

export const metadata: Metadata = { title: "Paket" };

export default async function PackagesPage({ searchParams }: PageProps<"/admin/paket">) {
  await requireAdmin();
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data, error }, onHold] = await Promise.all([
    supabase.rpc("admin_list_packages"),
    isTryoutOnHold(),
  ]);
  const packages = (data ?? []) as AdminPackageSummary[];

  return (
    <>
      <PageHeader
        title="Paket Tryout & Latihan"
        description="Atur komposisi subtes, ambang batas, pengacakan, akses premium, dan soal tiap paket. Paket Latihan Materi tampil di dashboard peserta tanpa timer & lock-down."
        actions={
          <Link href="/admin/paket/baru" className={buttonClass.primary}>
            + Paket baru
          </Link>
        }
      />
      {param(sp.deleted) && (
        <div className="mb-4">
          <Notice tone="success">Paket dihapus.</Notice>
        </div>
      )}
      <TryoutHoldBanner onHold={onHold} />
      {!error && <ClearQuestions onHold={onHold} packages={packages.map((p) => ({ id: p.id, title: p.title }))} />}
      {error && <Notice tone="error">Gagal memuat paket.</Notice>}
      {!error && packages.length === 0 && <EmptyState>Belum ada paket.</EmptyState>}

      <ul className="space-y-3">
        {packages.map((p) => {
          const complete = isComplete(p.sections);
          return (
            <li key={p.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/admin/paket/${p.id}`} className="font-semibold text-slate-900 hover:text-brand-600">
                      {p.title}
                    </Link>
                    {p.is_practice && <Badge tone="accent">Latihan Materi</Badge>}
                    {p.is_published ? <Badge tone="green">Terbit</Badge> : <Badge>Draf</Badge>}
                    {p.is_premium ? <Badge tone="accent">Premium</Badge> : <Badge tone="brand">Gratis</Badge>}
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {p.category.name} · {DIFFICULTY_LABEL[p.difficulty]} · {p.is_practice ? "tanpa timer" : `${p.duration_minutes} menit`} ·{" "}
                    {p.attempts.toLocaleString("id-ID")} percobaan
                  </p>
                  <div className="mt-3">
                    <SectionProgress sections={p.sections} />
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link href={`/ujian/pratinjau/${p.id}`} className={buttonClass.secondary}>
                    Pratinjau
                  </Link>
                  <Link href={`/admin/paket/${p.id}/soal`} className={buttonClass.secondary}>
                    Atur soal
                  </Link>
                  <Link href={`/admin/paket/${p.id}`} className={buttonClass.secondary}>
                    Ubah
                  </Link>
                  <ActionButton
                    action={setPackagePublished.bind(null, p.id, !p.is_published)}
                    variant={p.is_published ? "secondary" : "primary"}
                    disabled={!p.is_published && !complete}
                    title={!p.is_published && !complete ? "Lengkapi soal dulu" : undefined}
                    confirmMessage={p.is_published ? `Batalkan penerbitan "${p.title}"?` : undefined}
                  >
                    {p.is_published ? "Jadikan draf" : "Terbitkan"}
                  </ActionButton>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
