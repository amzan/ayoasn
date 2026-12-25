import type { Metadata } from "next";
import { ActionButton } from "@/components/admin/ActionButton";
import { ActionForm, SubmitButton } from "@/components/admin/ActionForm";
import { Badge, Card, EmptyState, Field, inputClass, PageHeader } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/auth";
import { toWibInputValue } from "@/lib/flash-sale";
import { rupiah } from "@/lib/payments";
import { createClient } from "@/lib/supabase/server";
import { deleteVoucher, saveVoucher } from "../_actions/vouchers";

export const metadata: Metadata = { title: "Voucher" };

const GAME_LIMIT = 50;

interface VoucherRow {
  id: string;
  code: string;
  description: string;
  discount_type: "percent" | "fixed";
  discount_value: number;
  starts_at: string | null;
  ends_at: string;
  is_active: boolean;
  is_public: boolean;
  created_at: string;
}

function formatWib(iso: string | null): string {
  if (!iso) return "–";
  return (
    new Intl.DateTimeFormat("id-ID", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Asia/Jakarta",
    }).format(new Date(iso)) + " WIB"
  );
}

function VoucherForm({ voucher }: { voucher: VoucherRow | null }) {
  const key = voucher?.id ?? "new";
  return (
    <ActionForm
      action={saveVoucher.bind(null, voucher?.id ?? null)}
      resetOnSuccess={!voucher}
      className="space-y-4"
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Kode Voucher" htmlFor={`code-${key}`} hint="3–32 huruf/angka (otomatis huruf besar).">
          <input
            id={`code-${key}`}
            name="code"
            type="text"
            required
            maxLength={32}
            placeholder="HEMAT20"
            defaultValue={voucher?.code ?? ""}
            className={`${inputClass} uppercase`}
          />
        </Field>

        <Field label="Jenis Potongan" htmlFor={`type-${key}`}>
          <select
            id={`type-${key}`}
            name="discount_type"
            defaultValue={voucher?.discount_type ?? "percent"}
            className={inputClass}
          >
            <option value="percent">Persentase (%)</option>
            <option value="fixed">Nominal (Rp)</option>
          </select>
        </Field>

        <Field label="Nilai Potongan" htmlFor={`val-${key}`} hint="Persen: 1–90 | Nominal: min. 1000.">
          <input
            id={`val-${key}`}
            name="discount_value"
            type="number"
            min={1}
            required
            defaultValue={voucher?.discount_value ?? 10}
            className={inputClass}
          />
        </Field>

        <div className="flex flex-col justify-end gap-2 pb-2">
          <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-800">
            <input
              type="checkbox"
              name="is_active"
              defaultChecked={voucher ? voucher.is_active : true}
              className="size-4 accent-brand-600"
            />
            <span>Voucher aktif</span>
          </label>
          <label
            className="flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-800"
            title="Jika tidak dicentang, kode hanya bisa dipakai oleh yang mengetahuinya (tidak didaftar ke peserta)."
          >
            <input
              type="checkbox"
              name="is_public"
              defaultChecked={voucher ? voucher.is_public : true}
              className="size-4 accent-brand-600"
            />
            <span>Tampilkan ke peserta</span>
          </label>
        </div>
      </div>

      <Field label="Deskripsi Voucher" htmlFor={`desc-${key}`} hint="Tampil ke peserta saat memilih/memasukkan voucher.">
        <input
          id={`desc-${key}`}
          name="description"
          type="text"
          maxLength={200}
          placeholder="Contoh: Potongan khusus akhir tahun untuk semua paket"
          defaultValue={voucher?.description ?? ""}
          className={inputClass}
        />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Waktu Mulai (WIB, Opsional)" htmlFor={`start-${key}`} hint="Kosongkan jika langsung berlaku.">
          <input
            id={`start-${key}`}
            name="starts_at"
            type="datetime-local"
            defaultValue={toWibInputValue(voucher?.starts_at ?? null)}
            className={inputClass}
          />
        </Field>
        <Field label="Batas Waktu Berakhir (WIB)" htmlFor={`end-${key}`} hint="Wajib diisi.">
          <input
            id={`end-${key}`}
            name="ends_at"
            type="datetime-local"
            required
            defaultValue={toWibInputValue(voucher?.ends_at ?? null)}
            className={inputClass}
          />
        </Field>
      </div>

      <div className="flex items-center justify-end gap-2">
        <SubmitButton pendingText="Menyimpan…">{voucher ? "Simpan perubahan" : "+ Tambah Voucher"}</SubmitButton>
      </div>
    </ActionForm>
  );
}

export default async function VoucherAdminPage() {
  await requireAdmin();
  const supabase = await createClient();
  const list = () => supabase.from("vouchers").select("*", { count: "exact" }).order("created_at", { ascending: false });
  // Voucher dari game dipisah: satu per pemain, bisa jauh lebih banyak daripada voucher buatan admin.
  const [{ data }, { data: gameData, count: gameCount }] = await Promise.all([
    list().is("user_id", null),
    list().not("user_id", "is", null).limit(GAME_LIMIT),
  ]);
  const vouchers = (data ?? []) as VoucherRow[];
  const gameVouchers = (gameData ?? []) as VoucherRow[];
  const now = new Date().getTime();

  return (
    <>
      <PageHeader
        title="Kode Voucher"
        description="Buat dan kelola kode voucher diskon (persentase atau nominal) dengan durasi waktu. Voucher aktif yang ditandai “Tampilkan ke peserta” terlihat di halaman pembayaran; voucher privat hanya bisa dipakai dengan memasukkan kodenya."
      />

      <Card className="mb-6">
        <h2 className="mb-3 font-semibold">Buat voucher baru</h2>
        <VoucherForm voucher={null} />
      </Card>

      {vouchers.length === 0 ? (
        <EmptyState>Belum ada voucher. Buat voucher pertama di atas.</EmptyState>
      ) : (
        <div className="space-y-4">
          {vouchers.map((v) => {
            const endsMs = new Date(v.ends_at).getTime();
            const startsMs = v.starts_at ? new Date(v.starts_at).getTime() : null;
            const status = !v.is_active
              ? { label: "Nonaktif", tone: "slate" as const }
              : now >= endsMs
                ? { label: "Kedaluwarsa", tone: "red" as const }
                : startsMs && now < startsMs
                  ? { label: "Terjadwal", tone: "amber" as const }
                  : { label: "Aktif", tone: "green" as const };
            const discountLabel =
              v.discount_type === "percent" ? `Diskon ${v.discount_value}%` : `Potongan ${rupiah(v.discount_value)}`;

            return (
              <Card key={v.id} className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <code className="rounded-lg bg-brand-50 px-2.5 py-1 text-sm font-extrabold tracking-wide text-brand-800">
                        {v.code}
                      </code>
                      <Badge tone={status.tone}>{status.label}</Badge>
                      <Badge tone="accent">{discountLabel}</Badge>
                      {!v.is_public && <Badge tone="slate">Privat</Badge>}
                    </div>
                    {v.description && <p className="mt-1.5 text-sm text-slate-700">{v.description}</p>}
                    <p className="mt-1 text-xs text-slate-500">
                      Berlaku {v.starts_at ? `mulai ${formatWib(v.starts_at)} ` : ""}sampai{" "}
                      <strong>{formatWib(v.ends_at)}</strong>
                    </p>
                  </div>
                  <ActionButton
                    action={deleteVoucher.bind(null, v.id)}
                    variant="danger"
                    confirmMessage={`Hapus voucher ${v.code}?`}
                  >
                    Hapus
                  </ActionButton>
                </div>
                <details className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  <summary className="cursor-pointer text-xs font-semibold text-brand-700">
                    Ubah pengaturan voucher
                  </summary>
                  <div className="mt-3">
                    <VoucherForm voucher={v} />
                  </div>
                </details>
              </Card>
            );
          })}
        </div>
      )}

      {gameVouchers.length > 0 && (
        <details className="mt-6 rounded-xl border border-slate-200 bg-white p-4">
          <summary className="cursor-pointer font-semibold">Dari game ({gameCount})</summary>
          <p className="mt-2 text-sm text-slate-600">
            Terbit otomatis dari Meowi Quest: sekali pakai, hanya untuk akun pemenangnya, dan tidak bisa diubah.
            {(gameCount ?? 0) > GAME_LIMIT && ` Yang tampil hanya ${GAME_LIMIT} terbaru.`}
          </p>
          <ul className="mt-3 divide-y divide-slate-200">
            {gameVouchers.map((v) => (
              <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <code className="font-bold text-brand-800">{v.code}</code>
                  <Badge tone="accent">{`Diskon ${v.discount_value}%`}</Badge>
                  {!v.is_active ? (
                    <Badge tone="slate">Terpakai</Badge>
                  ) : now >= new Date(v.ends_at).getTime() ? (
                    <Badge tone="red">Kedaluwarsa</Badge>
                  ) : (
                    <Badge tone="green">Aktif</Badge>
                  )}
                  <span className="text-xs text-slate-500">sampai {formatWib(v.ends_at)}</span>
                </div>
                <ActionButton
                  action={deleteVoucher.bind(null, v.id)}
                  variant="danger"
                  confirmMessage={`Hapus voucher ${v.code}? Pemiliknya tidak bisa memakainya lagi.`}
                >
                  Hapus
                </ActionButton>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
