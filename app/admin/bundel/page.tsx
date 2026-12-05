import type { Metadata } from "next";
import { ActionForm, SubmitButton } from "@/components/admin/ActionForm";
import { Badge, Card, Field, inputClass, Notice, PageHeader } from "@/components/admin/ui";
import { listPackagesBrief } from "@/lib/admin/queries";
import { requireAdmin } from "@/lib/auth";
import { getBundle } from "@/lib/payments";
import { createClient } from "@/lib/supabase/server";
import { saveBundle } from "../_actions/bundle";

export const metadata: Metadata = { title: "Paket Bundel" };

export default async function BundlePage() {
  await requireAdmin();
  const supabase = await createClient();
  const [bundle, packages] = await Promise.all([getBundle(supabase), listPackagesBrief(supabase)]);

  return (
    <>
      <PageHeader
        title="Paket Bundel"
        description="Pilih tryout yang terbuka bagi pembeli Paket TryOut. Tryout yang ditambahkan nanti otomatis terbuka juga bagi yang sudah membeli."
      />
      {!bundle ? (
        <Notice tone="error">Bundel belum ada. Jalankan migrasi database terbaru.</Notice>
      ) : (
        <Card>
          <ActionForm action={saveBundle} className="space-y-5">
            <Field label="Harga (Rp)" htmlFor="price" hint="Tampil di beranda dan halaman pembayaran.">
              <input id="price" name="price" type="number" min={1000} step={1000} required defaultValue={bundle.price} className={`${inputClass} max-w-48`} />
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
      )}
    </>
  );
}
