import type { Metadata } from "next";
import { ActionForm, SubmitButton } from "@/components/admin/ActionForm";
import { Badge, Card, Field, inputClass, PageHeader } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/auth";
import { getPetSettings } from "@/lib/pet-settings";
import { savePetSettings } from "../_actions/pet";

export const metadata: Metadata = { title: "Pet Yoko" };

export default async function PetAdminPage() {
  await requireAdmin();
  const s = await getPetSettings();

  return (
    <>
      <PageHeader
        title="Pet Animasi Yoko"
        description="Atur visibilitas dan kata-kata dialog maskot Yoko yang muncul di beranda AyoASN."
      />

      <div className="mb-6 flex items-center gap-3">
        <Badge tone={s.enabled ? "green" : "slate"}>{s.enabled ? "Aktif di beranda" : "Disembunyikan"}</Badge>
        <span className="text-xs text-slate-500">{s.dialogs.length} kalimat dialog aktif</span>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
        <ActionForm action={savePetSettings}>
          <Card className="space-y-5">
            <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-medium text-slate-800">
              <input
                type="checkbox"
                name="enabled"
                defaultChecked={s.enabled}
                className="size-4 accent-brand-600"
              />
              <span>Tampilkan Pet Yoko di beranda publik</span>
            </label>

            <Field
              label="Kata-kata Dialog Yoko"
              htmlFor="pet-dialogs"
              hint="Tulis satu kalimat per baris (maks. 12 baris, masing-masing maks. 160 karakter). Dialog bergantian muncul di kotak bicara Yoko."
            >
              <textarea
                id="pet-dialogs"
                name="dialogs"
                rows={5}
                required
                defaultValue={s.dialogs.join("\n")}
                className={inputClass}
              />
            </Field>

            <div className="flex justify-end">
              <SubmitButton pendingText="Menyimpan…">Simpan Pengaturan Yoko</SubmitButton>
            </div>
          </Card>
        </ActionForm>

        <Card className="flex flex-col items-center justify-center text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/yoko-pet.png"
            alt="Maskot Yoko AyoASN"
            className="h-44 w-auto object-contain drop-shadow-md"
          />
          <p className="mt-3 text-sm font-bold text-slate-900">Yoko — Maskot AyoASN</p>
          <p className="mt-1 text-xs text-slate-500">
            Menyapa peserta, berjoget santai, berjalan ke kiri &amp; kanan di bagian bawah beranda.
          </p>
        </Card>
      </div>
    </>
  );
}
