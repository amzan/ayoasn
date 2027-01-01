import type { Metadata } from "next";
import { ActionButton } from "@/components/admin/ActionButton";
import { ActionForm, SubmitButton } from "@/components/admin/ActionForm";
import { Badge, Card, EmptyState, Field, inputClass, Notice, PageHeader } from "@/components/admin/ui";
import { listPackagesBrief } from "@/lib/admin/queries";
import { requireAdmin } from "@/lib/auth";
import { type EventBatch, formatEventDate, listToAkbarBatches } from "@/lib/events";
import { BUNDLE_ID, HEMAT_BUNDLE_ID } from "@/lib/payments";
import { createClient } from "@/lib/supabase/server";
import { deleteBundle, saveBundle } from "../_actions/bundle";

export const metadata: Metadata = { title: "Paket Bundel" };

interface AdminBundleRow {
  id: string;
  title: string;
  description: string;
  price: number;
  is_active: boolean;
  grants_new_packages: boolean;
  bundle_packages: { package_id: string }[];
  bundle_events: { event_id: string }[];
}

const BUILTIN_NOTES: Record<string, string> = {
  [BUNDLE_ID]: "Bundel utama: tryout yang ditambahkan nanti otomatis terbuka juga bagi yang sudah membeli.",
  [HEMAT_BUNDLE_ID]:
    "Paket Hemat Tryout di beranda: pembeli hanya mendapat tryout yang termasuk saat ia membeli.",
};

function BundleForm({
  bundle,
  packages,
  batches,
}: {
  bundle: AdminBundleRow | null;
  packages: Awaited<ReturnType<typeof listPackagesBrief>>;
  batches: EventBatch[];
}) {
  const key = bundle?.id ?? "new";
  const selected = new Set(bundle?.bundle_packages.map((p) => p.package_id) ?? []);
  const selectedEvents = new Set(bundle?.bundle_events.map((e) => e.event_id) ?? []);
  const ended = (b: EventBatch) => new Date(b.ends_at) <= new Date();
  // Batch yang sudah berakhir hanya tampil bila masih terpilih.
  const choices = batches.filter((b) => !ended(b) || selectedEvents.has(b.id));

  return (
    <ActionForm action={saveBundle.bind(null, bundle?.id ?? null)} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nama bundel paket" htmlFor={`title-${key}`}>
          <input
            id={`title-${key}`}
            name="title"
            type="text"
            required
            maxLength={120}
            placeholder="Misal: Paket Bundel SKD Lengkap"
            defaultValue={bundle?.title ?? ""}
            className={inputClass}
          />
        </Field>
        <Field label="Harga (Rp)" htmlFor={`price-${key}`} hint="Minimal Rp1.000.">
          <input
            id={`price-${key}`}
            name="price"
            type="number"
            min={1000}
            step={1000}
            required
            defaultValue={bundle?.price ?? 35000}
            className={inputClass}
          />
        </Field>
      </div>

      <Field label="Deskripsi bundel" htmlFor={`desc-${key}`} hint="Jelaskan isi atau keunggulan bundel ini.">
        <textarea
          id={`desc-${key}`}
          name="description"
          rows={2}
          maxLength={500}
          placeholder="Contoh: Akses penuh 5 paket tryout SKD premium beserta pembahasan lengkap."
          defaultValue={bundle?.description ?? ""}
          className={inputClass}
        />
      </Field>

      <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
        <label className="flex cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            name="is_active"
            defaultChecked={bundle ? bundle.is_active : true}
            className="size-4 accent-brand-600"
          />
          <span>Bundel aktif</span>
        </label>
        <label className="flex cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            name="grants_new_packages"
            defaultChecked={bundle ? bundle.grants_new_packages : false}
            className="size-4 accent-brand-600"
          />
          <span>Tryout baru yang ditambahkan otomatis terbuka untuk pembeli lama</span>
        </label>
      </div>

      <fieldset>
        <legend className="mb-2 text-sm font-medium text-slate-700">
          Paket yang di-bundel ({selected.size} dipilih)
        </legend>
        {packages.length === 0 ? (
          <p className="text-sm text-slate-500">Belum ada paket tryout.</p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {packages.map((p) => (
              <li key={p.id}>
                <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-200 px-3 py-2 text-sm hover:bg-slate-50 has-checked:border-brand-400 has-checked:bg-brand-50">
                  <input
                    type="checkbox"
                    name="package_id"
                    value={p.id}
                    defaultChecked={selected.has(p.id)}
                    className="size-4 accent-brand-600"
                  />
                  <span className="min-w-0 flex-1 truncate">{p.title}</span>
                  {p.is_premium ? <Badge tone="accent">Premium</Badge> : <Badge tone="brand">Gratis</Badge>}
                </label>
              </li>
            ))}
          </ul>
        )}
      </fieldset>

      <fieldset>
        <legend className="mb-1 text-sm font-medium text-slate-700">Pembeli otomatis terdaftar di Tryout Akbar</legend>
        <p className="mb-2 text-xs text-slate-500">
          Berlaku untuk pembayaran yang lunas setelah disimpan, sebelum acara berakhir. Bila kuota penuh, kuota bertambah
          otomatis untuk pembeli.
        </p>
        {choices.length === 0 ? (
          <p className="text-sm text-slate-500">
            Belum ada Tryout Akbar yang akan datang. Tambahkan batch di menu Tryout Akbar.
          </p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {choices.map((b) => (
              <li key={b.id}>
                <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-200 px-3 py-2 text-sm hover:bg-slate-50 has-checked:border-brand-400 has-checked:bg-brand-50">
                  <input
                    type="checkbox"
                    name="event_id"
                    value={b.id}
                    defaultChecked={selectedEvents.has(b.id)}
                    className="size-4 accent-brand-600"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{b.title}</span>
                    <span className="block text-xs text-slate-500">{formatEventDate(b.starts_at)}</span>
                  </span>
                  {ended(b) && <Badge tone="slate">Berakhir</Badge>}
                </label>
              </li>
            ))}
          </ul>
        )}
      </fieldset>

      <SubmitButton pendingText={bundle ? "Menyimpan…" : "Menambahkan…"}>
        {bundle ? "Simpan perubahan" : "Tambah bundel"}
      </SubmitButton>
    </ActionForm>
  );
}

export default async function BundlePage() {
  await requireAdmin();
  const supabase = await createClient();
  const [packages, batches, { data, error }] = await Promise.all([
    listPackagesBrief(supabase),
    listToAkbarBatches(supabase),
    supabase
      .from("bundles")
      .select("id, title, description, price, is_active, grants_new_packages, bundle_packages(package_id), bundle_events(event_id)")
      .order("created_at"),
  ]);
  const bundles = (data ?? []) as AdminBundleRow[];

  return (
    <>
      <PageHeader
        title="Paket Bundel"
        description="Kelola nama, deskripsi, harga, dan daftar paket tryout untuk setiap bundel, atau buat bundel baru."
      />

      <div className="space-y-6">
        <Card>
          <details className="group">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 font-semibold text-brand-700">
              <span>+ Tambah bundel baru</span>
              <span className="text-xs font-medium text-slate-500 group-open:hidden">Buka form</span>
              <span className="hidden text-xs font-medium text-slate-500 group-open:inline">Tutup</span>
            </summary>
            <div className="mt-4 border-t border-slate-100 pt-4">
              <BundleForm bundle={null} packages={packages} batches={batches} />
            </div>
          </details>
        </Card>

        {error && <Notice tone="error">Gagal memuat daftar bundel.</Notice>}
        {!error && bundles.length === 0 && <EmptyState>Belum ada paket bundel.</EmptyState>}

        {bundles.map((bundle) => {
          const note = BUILTIN_NOTES[bundle.id];
          return (
            <Card key={bundle.id}>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-semibold">{bundle.title}</h2>
                  <Badge tone={bundle.is_active ? "green" : "slate"}>{bundle.is_active ? "Aktif" : "Nonaktif"}</Badge>
                  {bundle.grants_new_packages && <Badge tone="brand">Auto-akses paket baru</Badge>}
                </div>
                <ActionButton
                  action={deleteBundle.bind(null, bundle.id)}
                  variant="danger"
                  confirmMessage={`Hapus bundel "${bundle.title}"? Bundel akan dihilangkan dari beranda publik.`}
                >
                  Hapus bundel
                </ActionButton>
              </div>
              {note && <p className="mb-4 text-sm text-slate-500">{note}</p>}
              <BundleForm bundle={bundle} packages={packages} batches={batches} />
            </Card>
          );
        })}
      </div>
    </>
  );
}
