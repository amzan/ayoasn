import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { requireUser } from "@/lib/auth";
import { messageForCode } from "@/lib/errors";
import { PAYMENT_TRIAL, rupiah } from "@/lib/payments";
import { qrisSvg } from "@/lib/qris";
import { createClient } from "@/lib/supabase/server";
import { simulatePayment } from "../actions";

export const metadata: Metadata = { title: "Pembayaran", robots: { index: false, follow: false } };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function PaymentPage({ params, searchParams }: PageProps<"/bayar/[id]">) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-md flex-1 px-4 py-8">
        <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-white" />}>
          <Payment params={params} searchParams={searchParams} />
        </Suspense>
      </main>
      <SiteFooter />
    </>
  );
}

async function Payment({
  params,
  searchParams,
}: {
  params: PageProps<"/bayar/[id]">["params"];
  searchParams: PageProps<"/bayar/[id]">["searchParams"];
}) {
  const { id } = await params;
  const { error } = await searchParams;
  if (!UUID.test(id)) notFound();
  await requireUser(`/bayar/${id}`);

  // RLS: hanya pemilik order (dan admin) yang bisa membacanya.
  const supabase = await createClient();
  const { data } = await supabase
    .from("orders")
    .select("id, amount, status, created_at, paid_at, package:packages(title), bundle:bundles(title)")
    .eq("id", id)
    .maybeSingle();
  if (!data) notFound();
  const order = data as unknown as {
    id: string;
    amount: number;
    status: "pending" | "paid";
    paid_at: string | null;
    package: { title: string } | null;
    bundle: { title: string } | null;
  };
  const item = order.bundle ? `${order.bundle.title} ${rupiah(order.amount)}` : (order.package?.title ?? "Paket tryout");

  if (order.status === "paid") {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
        <p className="mx-auto grid size-12 place-items-center rounded-full bg-emerald-100 text-2xl text-emerald-700">✓</p>
        <h1 className="mt-4 text-xl font-bold">Pembayaran berhasil</h1>
        <p className="mt-2 text-sm text-slate-600">
          {item} sudah aktif di akunmu dan bisa diakses selamanya.
        </p>
        <Link href="/dashboard" className="mt-6 block rounded-lg bg-brand-600 py-2.5 font-semibold text-white hover:bg-brand-700">
          Mulai tryout
        </Link>
      </div>
    );
  }

  const svg = await qrisSvg(order);
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      {PAYMENT_TRIAL && (
        <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-center text-xs font-semibold text-amber-800">
          UJI COBA: QRIS ini belum terhubung ke pembayaran sungguhan.
        </p>
      )}
      <p className="text-sm text-slate-500">Pembayaran untuk</p>
      <h1 className="text-lg font-bold">{item}</h1>
      <p className="mt-3 text-3xl font-extrabold tabular-nums text-brand-700">{rupiah(order.amount)}</p>

      <div className="mt-5 rounded-xl border border-slate-200 p-4">
        <p className="mb-2 text-center text-sm font-bold tracking-widest text-slate-700">QRIS</p>
        <div
          role="img"
          aria-label={`Kode QRIS sebesar ${rupiah(order.amount)}`}
          className="mx-auto w-full max-w-64 [&>svg]:h-auto [&>svg]:w-full"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
        <p className="mt-2 text-center text-xs text-slate-500">AYOASN UJICOBA · No. order {order.id.slice(0, 8).toUpperCase()}</p>
      </div>

      <ol className="mt-5 list-decimal space-y-1 pl-5 text-sm text-slate-600">
        <li>Buka aplikasi e-wallet atau mobile banking yang mendukung QRIS.</li>
        <li>Pindai kode di atas, pastikan nominalnya {rupiah(order.amount)}.</li>
        <li>Setelah membayar, paket langsung aktif di akunmu.</li>
      </ol>

      {typeof error === "string" && (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {messageForCode(error)}
        </p>
      )}

      {PAYMENT_TRIAL && (
        <form action={simulatePayment.bind(null, order.id)} className="mt-6">
          <button type="submit" className="w-full rounded-lg bg-accent-400 py-2.5 font-bold text-brand-900 hover:bg-accent-300">
            Simulasikan pembayaran berhasil
          </button>
        </form>
      )}
      <Link href={`/bayar/${order.id}`} className="mt-3 block text-center text-sm font-medium text-brand-600 hover:underline">
        Cek status pembayaran
      </Link>
    </div>
  );
}
