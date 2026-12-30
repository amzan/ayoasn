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
import { getBundle, HEMAT_BUNDLE_ID, rupiah } from "@/lib/payments";
import { createClient } from "@/lib/supabase/server";
import { requestPayout, savePayoutAccount } from "./actions";

export const metadata: Metadata = { title: "Affiliate", robots: { index: false, follow: false } };

interface AffiliateSummary {
  code: string;
  rate: number;
  min_payout: number;
  referrals: number;
  buyers: number;
  transactions: number;
  commission_total: number;
  paid_total: number;
  pending_total: number;
  balance: number;
}

interface PayoutAccount {
  method: "bank" | "ewallet";
  provider: string;
  account_number: string;
  account_name: string;
}

const PROVIDERS = ["BCA", "BRI", "BNI", "Mandiri", "BSI", "CIMB Niaga", "BTN", "Permata", "DANA", "GoPay", "OVO", "ShopeePay", "LinkAja"];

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
  const [{ data: summary }, { data: commissions }, { data: payouts }, { data: accountData }, { data: settings }, bundle, hemat] = await Promise.all([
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
    supabase
      .from("affiliate_payout_accounts")
      .select("method, provider, account_number, account_name")
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase.from("app_settings").select("marketing_kit_url").maybeSingle(),
    getBundle(supabase),
    getBundle(supabase, HEMAT_BUNDLE_ID),
  ]);
  const account = accountData as PayoutAccount | null;
  const kitUrl = settings?.marketing_kit_url as string | null | undefined;
  const s = summary as AffiliateSummary | null;
  if (!s) return <EmptyState>Gagal memuat data affiliate. Muat ulang halaman.</EmptyState>;
  const link = withRef(`${SITE_URL}/`, s.code);
  const promos = [bundle, hemat].filter((b) => b !== null && b.packageIds.size > 0) as NonNullable<typeof bundle>[];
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
          Bagikan tautanmu. Setiap kali teman yang mendaftar lewat tautan itu membeli paket apa pun, kamu mendapat komisi{" "}
          <strong>{Number(s.rate)}%</strong> dari nominal yang dibayar. Berlaku untuk semua transaksinya, tanpa batas waktu.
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

      {promos.length > 0 && (
        <Card>
          <h2 className="font-semibold">Paket yang bisa kamu promosikan</h2>
          <ul className="mt-3 divide-y divide-slate-100">
            {promos.map((b) => (
              <li key={b.id} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1 text-sm">
                  <p className="font-semibold">
                    {b.title} {rupiah(b.price)}
                  </p>
                  <p className="text-slate-500">
                    {b.packageIds.size} tryout premium · komisi{" "}
                    <strong className="text-emerald-700">{rupiah(Math.round((b.price * Number(s.rate)) / 100))}</strong> per
                    pembelian
                  </p>
                </div>
                <ShareButton
                  path="/#paket"
                  title={`${b.title} AyoASN ${rupiah(b.price)}`}
                  label="Bagikan"
                  className="rounded-lg border border-brand-600 px-4 py-2 text-sm font-semibold text-brand-700 hover:bg-brand-50"
                />
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-slate-500">
            Komisi dihitung dari nominal yang dibayar, jadi lebih kecil bila pembeli sedang mendapat diskon.
          </p>
        </Card>
      )}

      {kitUrl && (
        <Card>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-semibold">Marketing kit</h2>
              <p className="mt-1 text-sm text-slate-500">Materi promosi siap pakai untuk membantumu membagikan tautan affiliate.</p>
            </div>
            <a
              href={kitUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-lg bg-brand-600 px-4 py-2 text-center text-sm font-semibold whitespace-nowrap text-white hover:bg-brand-700"
            >
              Buka marketing kit
            </a>
          </div>
        </Card>
      )}

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {[
          { k: "Pendaftar", v: Number(s.referrals).toLocaleString("id-ID") },
          { k: "Pembeli", v: Number(s.buyers).toLocaleString("id-ID") },
          { k: "Transaksi", v: Number(s.transactions ?? 0).toLocaleString("id-ID") },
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
        <h2 className="font-semibold">Rekening pencairan</h2>
        <p className="mt-1 text-sm text-slate-500">
          Rekening bank atau nomor HP e-wallet tujuan transfer komisi. Hanya kamu yang bisa melihatnya; admin baru menerima
          datanya saat kamu mengajukan pencairan.
        </p>
        {account && (
          <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-sm">
            <span className="font-semibold">{account.provider}</span> · {account.account_number} · a.n. {account.account_name}
          </p>
        )}
        <details className="mt-3" open={!account}>
          <summary className="cursor-pointer text-sm font-medium text-brand-600">
            {account ? "Ubah rekening" : "Isi rekening"}
          </summary>
          <ActionForm action={savePayoutAccount} className="mt-3 grid gap-3 sm:grid-cols-2">
            <Field label="Jenis" htmlFor="method">
              <select id="method" name="method" required defaultValue={account?.method ?? "bank"} className={inputClass}>
                <option value="bank">Rekening bank</option>
                <option value="ewallet">E-wallet</option>
              </select>
            </Field>
            <Field label="Nama bank / e-wallet" htmlFor="provider" hint="Mis. BCA, BRI, Mandiri, DANA, GoPay, OVO">
              <input
                id="provider"
                name="provider"
                list="payout-providers"
                required
                minLength={2}
                maxLength={60}
                defaultValue={account?.provider}
                className={inputClass}
              />
              <datalist id="payout-providers">
                {PROVIDERS.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            </Field>
            <Field label="Nomor rekening / nomor HP e-wallet" htmlFor="account_number" hint="E-wallet: nomor HP terdaftar, mis. 0812…">
              <input
                id="account_number"
                name="account_number"
                inputMode="numeric"
                required
                maxLength={25}
                defaultValue={account?.account_number}
                className={inputClass}
              />
            </Field>
            <Field label="Atas nama" htmlFor="account_name" hint="Sesuai nama di bank / e-wallet.">
              <input
                id="account_name"
                name="account_name"
                required
                minLength={2}
                maxLength={100}
                defaultValue={account?.account_name}
                className={inputClass}
              />
            </Field>
            <div className="sm:col-span-2">
              <SubmitButton>Simpan rekening</SubmitButton>
            </div>
          </ActionForm>
        </details>
      </Card>

      <Card>
        <h2 className="font-semibold">Cairkan komisi</h2>
        <p className="mt-1 text-sm text-slate-500">
          Minimal pencairan {rupiah(s.min_payout)}. Admin mentransfer secara manual ke rekening pencairanmu.
        </p>
        {hasPending ? (
          <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
            Pengajuan sebelumnya ({rupiah(s.pending_total)}) sedang diproses admin.
          </p>
        ) : !canWithdraw ? (
          <p className="mt-4 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">
            Saldo belum mencapai batas minimal pencairan.
          </p>
        ) : !account ? (
          <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
            Isi rekening pencairan di atas terlebih dahulu.
          </p>
        ) : (
          <ActionForm action={requestPayout} className="mt-4 flex flex-wrap items-end gap-3" resetOnSuccess>
            <Field label="Jumlah (Rp)" htmlFor="amount" hint={`Saldo ${rupiah(s.balance)} · ke ${account.provider} ${account.account_number}`}>
              <input
                id="amount"
                name="amount"
                type="number"
                required
                min={s.min_payout}
                max={s.balance}
                defaultValue={s.balance}
                className={`${inputClass} max-w-48`}
              />
            </Field>
            <SubmitButton pendingText="Mengirim…">Ajukan pencairan</SubmitButton>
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
                  <p className="font-medium">Pembelian paket {rupiah(c.order_amount)}</p>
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
