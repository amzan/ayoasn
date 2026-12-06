import type { Metadata } from "next";
import { ActionForm, SubmitButton } from "@/components/admin/ActionForm";
import { Badge, buttonClass, Card, EmptyState, Field, formatDate, inputClass, Notice, PageHeader, Pagination } from "@/components/admin/ui";
import { pageParam, param } from "@/lib/admin/queries";
import { requireAdmin } from "@/lib/auth";
import { rupiah } from "@/lib/payments";
import { createClient } from "@/lib/supabase/server";
import { processPayout, recordPayout, saveAffiliateSettings } from "../_actions/affiliate";

export const metadata: Metadata = { title: "Affiliate" };

const PAGE_SIZE = 30;

interface Affiliate {
  id: string;
  full_name: string | null;
  email: string | null;
  code: string;
  referrals: number;
  buyers: number;
  commission_total: number;
  paid_total: number;
  pending_total: number;
  balance: number;
}

interface Payout {
  id: string;
  affiliate_id: string;
  amount: number;
  status: "pending" | "paid" | "rejected";
  method: "bank" | "ewallet" | null;
  bank_name: string | null;
  account_number: string | null;
  account_name: string | null;
  admin_note: string | null;
  requested_at: string;
  processed_at: string | null;
  full_name: string | null;
  email: string | null;
  code: string;
  balance: number;
}

const who = (x: { full_name: string | null; email: string | null; code: string }) =>
  `${x.full_name || "(tanpa nama)"} · ${x.email ?? "-"} · ${x.code}`;

export default async function AffiliateAdminPage({ searchParams }: PageProps<"/admin/affiliate">) {
  await requireAdmin();
  const sp = await searchParams;
  const q = param(sp.q);
  const page = pageParam(sp.page);

  const supabase = await createClient();
  const [{ data: settings }, { data: pendingData }, { data: historyData }, { data: affData, error }] = await Promise.all([
    supabase.from("app_settings").select("affiliate_rate, affiliate_min_payout").maybeSingle(),
    supabase.rpc("admin_list_payouts", { p_status: "pending", p_limit: 100 }),
    supabase.rpc("admin_list_payouts", { p_status: null, p_limit: 30 }),
    supabase.rpc("admin_list_affiliates", { p_search: q || null, p_limit: PAGE_SIZE, p_offset: (page - 1) * PAGE_SIZE }),
  ]);
  const pending = ((pendingData as { payouts?: Payout[] } | null)?.payouts ?? []) as Payout[];
  const history = (((historyData as { payouts?: Payout[] } | null)?.payouts ?? []) as Payout[]).filter((p) => p.status !== "pending");
  const {
    total = 0,
    commission_total = 0,
    paid_total = 0,
    pending_total = 0,
    affiliates = [],
  } = (affData ?? {}) as {
    total?: number;
    commission_total?: number;
    paid_total?: number;
    pending_total?: number;
    affiliates?: Affiliate[];
  };

  return (
    <>
      <PageHeader
        title="Affiliate"
        description="Komisi dari pembelian Paket TryOut oleh pengguna yang mendaftar lewat tautan affiliate. Pencairan ditransfer di luar sistem lalu dicatat di sini."
      />

      <dl className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { k: "Total komisi", v: rupiah(Number(commission_total)) },
          { k: "Sudah dibayar", v: rupiah(Number(paid_total)) },
          { k: "Menunggu dibayar", v: rupiah(Number(pending_total)) },
          { k: "Belum dicairkan", v: rupiah(Number(commission_total) - Number(paid_total) - Number(pending_total)) },
        ].map((x) => (
          <div key={x.k} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <dt className="text-xs text-slate-500">{x.k}</dt>
            <dd className="mt-1 text-lg font-bold">{x.v}</dd>
          </div>
        ))}
      </dl>

      <Card className="mb-6">
        <h2 className="mb-3 font-semibold">Pengaturan</h2>
        <ActionForm action={saveAffiliateSettings} className="flex flex-wrap items-end gap-3">
          <Field label="Komisi (%)" htmlFor="rate" hint="Dari harga Paket TryOut. Berlaku untuk pembelian berikutnya.">
            <input
              id="rate"
              name="rate"
              type="number"
              min={0}
              max={100}
              step={0.01}
              required
              defaultValue={Number(settings?.affiliate_rate ?? 20)}
              className={`${inputClass} max-w-32`}
            />
          </Field>
          <Field label="Minimal pencairan (Rp)" htmlFor="min_payout">
            <input
              id="min_payout"
              name="min_payout"
              type="number"
              min={0}
              step={1000}
              required
              defaultValue={settings?.affiliate_min_payout ?? 50000}
              className={`${inputClass} max-w-40`}
            />
          </Field>
          <SubmitButton>Simpan</SubmitButton>
        </ActionForm>
      </Card>

      <section className="mb-8">
        <h2 className="mb-2 font-semibold">Pengajuan pencairan ({pending.length})</h2>
        {pending.length === 0 ? (
          <EmptyState>Tidak ada pengajuan yang menunggu.</EmptyState>
        ) : (
          <ul className="space-y-3">
            {pending.map((p) => (
              <li key={p.id}>
                <Card>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 text-sm">
                      <p className="text-lg font-bold">{rupiah(p.amount)}</p>
                      <p className="text-slate-500">{who(p)}</p>
                      <p className="mt-1 font-medium">
                        {p.method === "ewallet" ? "E-wallet" : "Bank"} {p.bank_name} · {p.account_number} · a.n. {p.account_name}
                      </p>
                      <p className="text-xs text-slate-500">Diajukan {formatDate(p.requested_at, true)}</p>
                    </div>
                    <Badge tone="amber">Menunggu</Badge>
                  </div>
                  <ActionForm action={processPayout} className="mt-3 flex flex-wrap items-end gap-2">
                    <input type="hidden" name="id" value={p.id} />
                    <Field label="Catatan / no. referensi transfer" htmlFor={`note-${p.id}`} className="min-w-56 flex-1">
                      <input id={`note-${p.id}`} name="note" maxLength={200} className={inputClass} />
                    </Field>
                    <SubmitButton name="status" value="paid" pendingText="Memproses…">
                      Sudah ditransfer
                    </SubmitButton>
                    <SubmitButton name="status" value="rejected" variant="danger" pendingText="Memproses…">
                      Tolak
                    </SubmitButton>
                  </ActionForm>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mb-8">
        <h2 className="mb-2 font-semibold">Affiliator</h2>
        <form className="mb-3 flex gap-2">
          <input name="q" defaultValue={q} placeholder="Cari email, nama, atau kode…" aria-label="Cari affiliator" className={inputClass} />
          <button type="submit" className={buttonClass.secondary}>
            Cari
          </button>
        </form>
        {error && <Notice tone="error">Gagal memuat affiliator.</Notice>}
        {!error && affiliates.length === 0 ? (
          <EmptyState>Belum ada affiliator dengan rujukan.</EmptyState>
        ) : (
          <ul className="divide-y rounded-2xl border border-slate-200 bg-white shadow-sm">
            {affiliates.map((a) => (
              <li key={a.id} className="px-4 py-3 text-sm">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{a.full_name || "(tanpa nama)"}</p>
                    <p className="truncate text-xs text-slate-500">
                      {a.email} · kode {a.code} · {a.referrals} pendaftar · {a.buyers} pembeli
                    </p>
                  </div>
                  <div className="text-right text-xs text-slate-500">
                    <p>
                      Komisi <span className="font-semibold text-slate-900">{rupiah(Number(a.commission_total))}</span> · dibayar{" "}
                      {rupiah(Number(a.paid_total))}
                      {Number(a.pending_total) > 0 && ` · menunggu ${rupiah(Number(a.pending_total))}`}
                    </p>
                    <p>
                      Saldo <span className="font-semibold text-emerald-700">{rupiah(Number(a.balance))}</span>
                    </p>
                  </div>
                </div>
                {Number(a.balance) > 0 && (
                  <details className="mt-2">
                    <summary className="cursor-pointer text-xs font-medium text-brand-600">Catat pencairan manual</summary>
                    <ActionForm
                      action={recordPayout}
                      className="mt-2 flex flex-wrap items-end gap-2"
                      confirmMessage="Catat pencairan ini sebagai sudah ditransfer?"
                    >
                      <input type="hidden" name="affiliate_id" value={a.id} />
                      <Field label="Jumlah (Rp)" htmlFor={`amt-${a.id}`}>
                        <input
                          id={`amt-${a.id}`}
                          name="amount"
                          type="number"
                          min={1}
                          max={a.balance}
                          defaultValue={a.balance}
                          required
                          className={`${inputClass} max-w-40`}
                        />
                      </Field>
                      <Field label="Catatan / rekening tujuan" htmlFor={`rn-${a.id}`} className="min-w-56 flex-1">
                        <input id={`rn-${a.id}`} name="note" maxLength={200} className={inputClass} />
                      </Field>
                      <SubmitButton>Catat</SubmitButton>
                    </ActionForm>
                  </details>
                )}
              </li>
            ))}
          </ul>
        )}
        <Pagination
          page={page}
          pageCount={Math.ceil(total / PAGE_SIZE)}
          hrefFor={(p) => `/admin/affiliate?${new URLSearchParams({ ...(q ? { q } : {}), page: String(p) })}`}
        />
      </section>

      <section>
        <h2 className="mb-2 font-semibold">Riwayat pencairan terbaru</h2>
        {history.length === 0 ? (
          <EmptyState>Belum ada pencairan yang diproses.</EmptyState>
        ) : (
          <ul className="divide-y rounded-2xl border border-slate-200 bg-white shadow-sm">
            {history.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{rupiah(p.amount)}</p>
                  <p className="truncate text-xs text-slate-500">
                    {who(p)} · {formatDate(p.processed_at, true)}
                    {p.bank_name && ` · ${p.bank_name} ${p.account_number}`}
                    {p.admin_note && ` · ${p.admin_note}`}
                  </p>
                </div>
                {p.status === "paid" ? <Badge tone="green">Dibayar</Badge> : <Badge tone="red">Ditolak</Badge>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
