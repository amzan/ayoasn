import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ActionForm, SubmitButton } from "@/components/admin/ActionForm";
import { Badge, Card, EmptyState, Field, formatDate, inputClass } from "@/components/admin/ui";
import { ShareButton } from "@/components/ShareButton";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { withRef } from "@/lib/affiliate";
import { requireUser } from "@/lib/auth";
import { SITE_URL } from "@/lib/env";
import { rupiah } from "@/lib/payments";
import { createClient } from "@/lib/supabase/server";
import { requestPayout } from "./actions";

export const metadata: Metadata = { title: "Affiliate", robots: { index: false, follow: false } };

interface AffiliateSummary {
  code: string;
  rate: number;
  min_payout: number;
  referrals: number;
  buyers: number;
  commission_total: number;
  paid_total: number;
  pending_total: number;
  balance: number;
}

const PAYOUT_STATUS = {
  pending: { label: "Menunggu", tone: "amber" },
  paid: { label: "Dibayar", tone: "green" },
  rejected: { label: "Ditolak", tone: "red" },
} as const;

export default function AffiliatePage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8">
        <Suspense fallback={<div className="h-48 animate-pulse rounded-2xl bg-white" />}>
          <AffiliateContent />
        </Suspense>
      </main>
      <SiteFooter />
    </>
  );
}

async function AffiliateContent() {
  const user = await requireUser("/dashboard/affiliate");
  const supabase = await createClient();
  const [{ data: summary }, { data: commissions }, { data: payouts }] = await Promise.all([
    supabase.rpc("affiliate_summary"),
    supabase
      .from("affiliate_commissions")
      .select("id, order_amount, rate, amount, created_at")
      .eq("affiliate_id", user.id)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("affiliate_payouts")
      .select("id, amount, status, bank_name, account_number, admin_note, requested_at, processed_at")
      .eq("affiliate_id", user.id)
      .order("requested_at", { ascending: false })
      .limit(50),
  ]);
  const s = summary as AffiliateSummary | null;
  if (!s) return <EmptyState>Gagal memuat data affiliate. Muat ulang halaman.</EmptyState>;
  const link = withRef(`${SITE_URL}/`, s.code);
  const hasPending = (payouts ?? []).some((p) => p.status === "pending");
  const canWithdraw = !hasPending && s.balance >= s.min_payout && s.balance > 0;

  return (
    <div className="space-y-6">
      <div>
        <Link href="/dashboard" className="text-sm text-slate-500 hover:text-brand-600">
          ← Dashboard
        </Link>
        <h1 className="mt-1 text-2xl font-bold">Program Affiliate</h1>
        <p className="mt-1 text-sm text-slate-500">
          Bagikan tautanmu. Setiap teman yang mendaftar lewat tautan itu lalu membeli Paket TryOut memberimu komisi{" "}
          <strong>{Number(s.rate)}%</strong> dari harga paket.
        </p>
      </div>

      <Card>
        <p className="text-sm text-slate-500">Kode affiliate</p>
        <p className="mt-1 font-mono text-2xl font-bold tracking-widest">{s.code}</p>
        <p className="mt-4 text-sm text-slate-500">Tautan affiliate</p>
        <div className="mt-1 flex flex-col gap-2 sm:flex-row">
          <input readOnly value={link} aria-label="Tautan affiliate" className={`${inputClass} font-mono`} />
          <ShareButton
            path="/"
            label="Salin tautan"
            copyOnly
            className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold whitespace-nowrap text-white hover:bg-brand-700"
          />
        </div>
        <p className="mt-2 text-xs text-slate-500">
          Kode juga otomatis ditempel saat kamu memakai tombol <em>Bagikan</em> di halaman tryout atau artikel. Temanmu tidak perlu
          mengetik kode apa pun.
        </p>
      </Card>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { k: "Pendaftar", v: Number(s.referrals).toLocaleString("id-ID") },
          { k: "Pembeli", v: Number(s.buyers).toLocaleString("id-ID") },
          { k: "Total komisi", v: rupiah(s.commission_total) },
          { k: "Saldo bisa dicairkan", v: rupiah(s.balance) },
        ].map((x) => (
          <div key={x.k} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <dt className="text-xs text-slate-500">{x.k}</dt>
            <dd className="mt-1 text-lg font-bold">{x.v}</dd>
          </div>
        ))}
      </dl>

      <Card>
        <h2 className="font-semibold">Cairkan komisi</h2>
        <p className="mt-1 text-sm text-slate-500">
          Minimal pencairan {rupiah(s.min_payout)}. Admin mentransfer secara manual ke rekening/e-wallet yang kamu isi.
        </p>
        {hasPending ? (
          <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
            Pengajuan sebelumnya ({rupiah(s.pending_total)}) sedang diproses admin.
          </p>
        ) : !canWithdraw ? (
          <p className="mt-4 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">
            Saldo belum mencapai batas minimal pencairan.
          </p>
        ) : (
          <ActionForm action={requestPayout} className="mt-4 grid gap-3 sm:grid-cols-2" resetOnSuccess>
            <Field label="Jumlah (Rp)" htmlFor="amount" hint={`Saldo ${rupiah(s.balance)}`}>
              <input
                id="amount"
                name="amount"
                type="number"
                required
                min={s.min_payout}
                max={s.balance}
                defaultValue={s.balance}
                className={inputClass}
              />
            </Field>
            <Field label="Bank / e-wallet" htmlFor="bank_name" hint="Mis. BCA, BRI, DANA, GoPay">
              <input id="bank_name" name="bank_name" required maxLength={60} className={inputClass} />
            </Field>
            <Field label="Nomor rekening / HP" htmlFor="account_number">
              <input id="account_number" name="account_number" required maxLength={40} className={inputClass} />
            </Field>
            <Field label="Atas nama" htmlFor="account_name">
              <input id="account_name" name="account_name" required maxLength={100} className={inputClass} />
            </Field>
            <div className="sm:col-span-2">
              <SubmitButton pendingText="Mengirim…">Ajukan pencairan</SubmitButton>
            </div>
          </ActionForm>
        )}
      </Card>

      <section>
        <h2 className="mb-2 font-semibold">Riwayat pencairan</h2>
        {(payouts ?? []).length === 0 ? (
          <EmptyState>Belum ada pencairan.</EmptyState>
        ) : (
          <ul className="divide-y rounded-2xl border border-slate-200 bg-white shadow-sm">
            {(payouts ?? []).map((p) => {
              const st = PAYOUT_STATUS[p.status as keyof typeof PAYOUT_STATUS];
              return (
                <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{rupiah(p.amount)}</p>
                    <p className="truncate text-xs text-slate-500">
                      {formatDate(p.requested_at, true)}
                      {p.bank_name && ` · ${p.bank_name} ${p.account_number}`}
                      {p.admin_note && ` · ${p.admin_note}`}
                    </p>
                  </div>
                  <Badge tone={st.tone}>{st.label}</Badge>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section>
        <h2 className="mb-2 font-semibold">Riwayat komisi</h2>
        {(commissions ?? []).length === 0 ? (
          <EmptyState>Belum ada komisi. Bagikan tautanmu untuk mulai mendapatkan komisi.</EmptyState>
        ) : (
          <ul className="divide-y rounded-2xl border border-slate-200 bg-white shadow-sm">
            {(commissions ?? []).map((c) => (
              <li key={c.id} className="flex items-center gap-4 px-4 py-3 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">Pembelian Paket TryOut {rupiah(c.order_amount)}</p>
                  <p className="text-xs text-slate-500">
                    {formatDate(c.created_at, true)} · {Number(c.rate)}%
                  </p>
                </div>
                <span className="font-semibold text-emerald-700 tabular-nums">+{rupiah(c.amount)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
