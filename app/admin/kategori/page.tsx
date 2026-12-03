import type { Metadata } from "next";
import { ActionButton } from "@/components/admin/ActionButton";
import { ActionForm, SubmitButton } from "@/components/admin/ActionForm";
import { Badge, Card, EmptyState, Field, inputClass, PageHeader } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { deleteCategory, saveCategory } from "../_actions/catalog";

export const metadata: Metadata = { title: "Kategori" };

interface CategoryRow {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  sort_order: number;
  is_active: boolean;
  packages: { count: number }[];
}

export default async function CategoriesPage() {
  await requireAdmin();
  const supabase = await createClient();
  const { data } = await supabase
    .from("categories")
    .select("id, slug, name, description, sort_order, is_active, packages(count)")
    .order("sort_order")
    .order("name");
  const categories = (data ?? []) as CategoryRow[];

  return (
    <>
      <PageHeader title="Kategori" description="Pengelompokan paket tryout yang tampil di halaman publik." />

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-3">
          {categories.length === 0 && <EmptyState>Belum ada kategori.</EmptyState>}
          {categories.map((c) => {
            const used = c.packages[0]?.count ?? 0;
            return (
              <Card key={c.id} className="p-0!">
                <details className="group">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-slate-900">{c.name}</span>
                        {!c.is_active && <Badge tone="amber">Nonaktif</Badge>}
                        <Badge>{used} paket</Badge>
                      </div>
                      <p className="truncate text-xs text-slate-500">/{c.slug}</p>
                    </div>
                    <span className="text-sm text-brand-600 group-open:hidden">Ubah</span>
                    <span className="hidden text-sm text-slate-500 group-open:inline">Tutup</span>
                  </summary>
                  <div className="border-t border-slate-100 p-4">
                    <CategoryForm category={c} />
                    <div className="mt-3 flex justify-end">
                      <ActionButton
                        action={deleteCategory.bind(null, c.id)}
                        variant="danger"
                        disabled={used > 0}
                        title={used > 0 ? "Kategori masih dipakai paket" : "Hapus kategori"}
                        confirmMessage={`Hapus kategori "${c.name}"?`}
                      >
                        Hapus
                      </ActionButton>
                    </div>
                  </div>
                </details>
              </Card>
            );
          })}
        </div>

        <Card className="h-fit">
          <h2 className="mb-4 font-semibold">Tambah kategori</h2>
          <CategoryForm />
        </Card>
      </div>
    </>
  );
}

function CategoryForm({ category }: { category?: CategoryRow }) {
  const p = category?.id ?? "new";
  return (
    <ActionForm action={saveCategory} resetOnSuccess={!category} className="space-y-3">
      {category && <input type="hidden" name="id" value={category.id} />}
      <Field label="Nama" htmlFor={`name-${p}`}>
        <input id={`name-${p}`} name="name" required defaultValue={category?.name} className={inputClass} />
      </Field>
      <Field label="Slug" htmlFor={`slug-${p}`} hint="Kosongkan untuk dibuat otomatis dari nama.">
        <input id={`slug-${p}`} name="slug" defaultValue={category?.slug} className={inputClass} placeholder="cpns" />
      </Field>
      <Field label="Deskripsi" htmlFor={`desc-${p}`}>
        <textarea id={`desc-${p}`} name="description" rows={2} defaultValue={category?.description ?? ""} className={inputClass} />
      </Field>
      <div className="flex items-end gap-3">
        <Field label="Urutan" htmlFor={`order-${p}`} className="w-24">
          <input id={`order-${p}`} name="sort_order" type="number" defaultValue={category?.sort_order ?? 0} className={inputClass} />
        </Field>
        <label className="flex items-center gap-2 pb-2 text-sm text-slate-700">
          <input type="checkbox" name="is_active" defaultChecked={category?.is_active ?? true} className="size-4 accent-brand-600" />
          Aktif (tampil publik)
        </label>
      </div>
      <SubmitButton>{category ? "Simpan perubahan" : "Tambah kategori"}</SubmitButton>
    </ActionForm>
  );
}
