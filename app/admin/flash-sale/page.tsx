import type { Metadata } from "next";
import { ActionForm, SubmitButton } from "@/components/admin/ActionForm";
import { Badge, Card, Field, inputClass, PageHeader } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/auth";
import { applyFlashSale, getFlashSaleSettings, getFlashSaleStatus, toWibInputValue } from "@/lib/flash-sale";
import { rupiah } from "@/lib/payments";
import { saveFlashSale } from "../_actions/flash-sale";

export const metadata: Metadata = { title: "Flash Sale" };

function formatWib(iso: string | null): string {
  if (!iso) return "–";
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Jakarta",
  }).format(new Date(iso)) + " WIB";
}

export default async function FlashSaleAdminPage() {
  await requireAdmin();
  const s = await getFlashSaleSettings();
  const status = getFlashSaleStatus(s);

  const badgeMap = {
    active: { label: `Aktif · Diskon ${s.discountPercent}%`, tone: "green" as const },
    scheduled: { label: "Terjadwal", tone: "amber" as const },
    ended: { label: "Berakhir (Timer Hidden)", tone: "red" as const },
    inactive: { label: "Nonaktif", tone: "slate" as const },
  };
  const { label: statusLabel, tone: statusTone } = badgeMap[status];

  const samplePrices = [15000, 35000, 49000, 79000];

  return (
    <>
      <PageHeader
        title="Diskon Flash Sale"
        description="Atur diskon persentase dan batas waktu (tanggal & jam WIB). Timer hitung mundur otomatis muncul di beranda selama promo aktif, dan tersembunyi jika tidak ada promo."
      />

      <div className="mb-6 flex flex-wrap items-center gap-3">
        <Badge tone={statusTone}>{statusLabel}</Badge>
        {s.active && s.endsAt && (
          <span className="text-xs text-slate-600">
            Berakhir: <strong>{formatWib(s.endsAt)}</strong>
          </span>
        )}
      </div>

      <ActionForm action={saveFlashSale} className="space-y-6">
        <Card className="space-y-5">
          <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-medium text-slate-800">
            <input
              type="checkbox"
              name="active"
              defaultChecked={s.active}
              className="size-4 accent-brand-600"
            />
            <span>Aktifkan Flash Sale di beranda dan potong harga otomatis saat checkout</span>
          </label>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Judul / Label Promo"
              htmlFor="flash_title"
              hint="Ditampilkan pada banner timer di beranda (maks. 80 karakter)."
            >
              <input
                id="flash_title"
                name="title"
                type="text"
                maxLength={80}
                placeholder="Flash Sale Akhir Tahun"
                defaultValue={s.title}
                className={inputClass}
              />
            </Field>

            <Field
              label="Persentase Diskon (%)"
              htmlFor="flash_discount"
              hint="Isi 1–90%. Berlaku untuk semua paket tryout premium & bundel."
            >
              <input
                id="flash_discount"
                name="discount_percent"
                type="number"
                min={0}
                max={90}
                step={1}
                defaultValue={s.discountPercent}
                className={inputClass}
              />
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Waktu Mulai (Tanggal & Jam WIB, Opsional)"
              htmlFor="flash_starts_at"
              hint="Kosongkan jika promo langsung mulai saat disimpan."
            >
              <input
                id="flash_starts_at"
                name="starts_at"
                type="datetime-local"
                defaultValue={toWibInputValue(s.startsAt)}
                className={inputClass}
              />
            </Field>

            <Field
              label="Batas Waktu Berakhir (Tanggal & Jam WIB)"
              htmlFor="flash_ends_at"
              hint="Wajib diisi saat Flash Sale aktif. Timer beranda menghitung mundur ke waktu ini."
            >
              <input
                id="flash_ends_at"
                name="ends_at"
                type="datetime-local"
                defaultValue={toWibInputValue(s.endsAt)}
                className={inputClass}
              />
            </Field>
          </div>

          <div className="flex items-center justify-between gap-4 border-t border-slate-100 pt-4">
            <p className="text-xs text-slate-500">
              Jika peserta juga memiliki diskon Tryout Akbar, sistem otomatis memilih potongan terbesar.
            </p>
            <SubmitButton pendingText="Menyimpan...">Simpan Flash Sale</SubmitButton>
          </div>
        </Card>
      </ActionForm>

      {s.discountPercent > 0 && (
        <Card className="mt-6">
          <h2 className="text-sm font-semibold text-slate-800">
            Simulasi Harga dengan Diskon {s.discountPercent}%
          </h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-4">
            {samplePrices.map((p) => (
              <div key={p} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm">
                <p className="text-xs text-slate-500 line-through">{rupiah(p)}</p>
                <p className="font-bold text-brand-700">{rupiah(applyFlashSale(p, s.discountPercent))}</p>
              </div>
            ))}
          </div>
        </Card>
      )}
    </>
  );
}
