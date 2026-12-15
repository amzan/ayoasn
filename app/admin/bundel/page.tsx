import type { Metadata } from "next";
import { ActionForm, SubmitButton } from "@/components/admin/ActionForm";
import { Badge, Card, Field, inputClass, Notice, PageHeader } from "@/components/admin/ui";
import { listPackagesBrief } from "@/lib/admin/queries";
import { requireAdmin } from "@/lib/auth";
import { BUNDLE_ID, getBundle, HEMAT_BUNDLE_ID } from "@/lib/payments";
import { createClient } from "@/lib/supabase/server";
import { saveBundle } from "../_actions/bundle";

export const metadata: Metadata = { title: "Paket Bundel" };

const BUNDLES = [
  {
    id: BUNDLE_ID,
    name: "Paket TryOut",
    note: "Tryout yang ditambahkan nanti otomatis terbuka juga bagi yang sudah membeli.",
  },
  {
    id: HEMAT_BUNDLE_ID,
    name: "Paket Hemat Tryout",
    note: "Ditawarkan dengan 3 tryout premium; jumlah dan judul di beranda mengikuti pilihan di sini. Pembeli hanya mendapat tryout yang termasuk saat ia membeli, jadi mengganti isinya tidak mengubah akses pembeli lama.",
  },
];

export default async function BundlePage() {
  await requireAdmin();
  const supabase = await createClient();
  const [packages, ...bundles] = await Promise.all([
    listPackagesBrief(supabase),
    ...BUNDLES.map((b) => getBundle(supabase, b.id)),
  ]);

  return (
    <>
      <PageHeader title="Paket Bundel" description="Atur harga dan tryout yang terbuka bagi pembeli setiap bundel." />
      <div className="space-y-6">
        {BUNDLES.map((b, i) => {
          const bundle = bundles[i];
          if (!bundle) {
            return (
              <Notice key={b.id} tone="error">
                {b.name} belum ada. Jalankan migrasi database terbaru.
              </Notice>
            );
          }
          return (
            <Card key={b.id}>
              <h2 className="font-semibold">{bundle.title}</h2>
              <p className="mt-1 mb-4 text-sm text-slate-500">{b.note}</p>
              <ActionForm action={saveBundle.bind(null, b.id)} className="space-y-5">
                <Field label="Harga (Rp)" htmlFor={`price-${b.id}`} hint="Tampil di beranda dan halaman pembayaran.">
                  <input id={`price-${b.id}`} name="price" type="number" min={1000} step={1000} required defaultValue={bundle.price} className={`${inputClass} max-w-48`} />
                </Field>
                <fieldset>
                  <legend className="mb-2 text-sm font-medium text-slate-700">
                    Tryout dalam bundel ({bundle.packageIds.size} dipilih)
                  </legend>
                  {packages.length === 0 ? (
                    <p className="text-sm text-slate-500">Belum ada paket tryout.</p>
                  ) : (
                    <ul className="grid gap-2 sm:grid-cols-2">
                      {packages.map((p) => (
                        <li key={p.id}>
                          <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-200 px-3 py-2 text-sm hover:bg-slate-50 has-checked:border-brand-400 has-checked:bg-brand-50">
                            <input type="checkbox" name="package_id" value={p.id} defaultChecked={bundle.packageIds.has(p.id)} className="size-4 accent-brand-600" />
                            <span className="min-w-0 flex-1 truncate">{p.title}</span>
                            {p.is_premium ? <Badge tone="accent">Premium</Badge> : <Badge tone="brand">Gratis</Badge>}
                          </label>
                        </li>
                      ))}
                    </ul>
                  )}
                </fieldset>
                <SubmitButton>Simpan</SubmitButton>
              </ActionForm>
            </Card>
          );
        })}
      </div>
    </>
  );
}
