import type { Metadata } from "next";
import Link from "next/link";
import { ActionButton } from "@/components/admin/ActionButton";
import { Badge, buttonClass, EmptyState, formatDate, Notice, PageHeader } from "@/components/admin/ui";
import { param } from "@/lib/admin/queries";
import { requireAdmin } from "@/lib/auth";
import { type AdminPopup, popupStatus } from "@/lib/popups";
import { createClient } from "@/lib/supabase/server";
import { deletePopup, setPopupActive } from "../_actions/popups";

export const metadata: Metadata = { title: "Iklan Pop Up" };

export default async function PopupsPage({ searchParams }: PageProps<"/admin/popup">) {
  await requireAdmin();
  const sp = await searchParams;
  const supabase = await createClient();
  const { data, error } = await supabase.from("popups").select("*").order("created_at", { ascending: false });
  const popups = (data ?? []) as AdminPopup[];

  return (
    <>
      <PageHeader
        title="Iklan Pop Up"
        description="Poster acara/promosi yang muncul di halaman publik. Pengunjung melihat satu pop up per kunjungan (yang terbaru dulu); setelah ditutup, pop up itu tidak muncul lagi selama 24 jam."
        actions={
          <Link href="/admin/popup/baru" className={buttonClass.primary}>
            + Pop up baru
          </Link>
        }
      />
      {param(sp.saved) && (
        <div className="mb-4">
          <Notice tone="success">Pop up tersimpan.</Notice>
        </div>
      )}
      {error && <Notice tone="error">Gagal memuat pop up.</Notice>}
      {!error && popups.length === 0 && <EmptyState>Belum ada pop up.</EmptyState>}
      <ul className="space-y-3">
        {popups.map((p) => {
          const status = popupStatus(p);
          return (
            <li key={p.id} className="flex flex-wrap items-center gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.image_url} alt="" className="h-24 w-20 rounded-lg border border-slate-200 object-cover" />
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-semibold text-slate-900">{p.title}</p>
                <p className="mt-1 text-xs text-slate-500">
                  {p.starts_at ? formatDate(p.starts_at, true) : "Langsung tayang"} –{" "}
                  {p.ends_at ? `${formatDate(p.ends_at, true)} WIB` : "tanpa batas"}
                </p>
                {p.link_url && <p className="mt-1 truncate text-xs text-slate-500">Tautan: {p.link_url}</p>}
                <div className="mt-2">
                  <Badge tone={status.tone}>{status.label}</Badge>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link href={`/admin/popup/${p.id}`} className={buttonClass.secondary}>
                  Ubah
                </Link>
                <ActionButton action={setPopupActive.bind(null, p.id, !p.is_active)} variant="secondary">
                  {p.is_active ? "Nonaktifkan" : "Aktifkan"}
                </ActionButton>
                <ActionButton action={deletePopup.bind(null, p.id)} variant="danger" confirmMessage={`Hapus pop up "${p.title}"?`}>
                  Hapus
                </ActionButton>
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
