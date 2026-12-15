import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { SubmitButton } from "@/components/SubmitButton";
import { requireUser } from "@/lib/auth";
import { messageForCode } from "@/lib/errors";
import { isMayarConfigured, syncPendingOrders } from "@/lib/mayar";
import { qrisImage, rupiah } from "@/lib/payments";
import { createClient } from "@/lib/supabase/server";
import { confirmPayment, payWithMayar } from "../actions";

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
  const user = await requireUser(`/bayar/${id}`);
  // Peserta kembali dari checkout Mayar: lunasi sekarang tanpa menunggu webhook.
  await syncPendingOrders({ userId: user.id, orderId: id });

  // RLS: hanya pemilik order (dan admin) yang bisa membacanya.
  const supabase = await createClient();
  const { data } = await supabase
    .from("orders")
    .select("id, amount, discount_amount, status, created_at, paid_at, confirmed_at, bundle_id, package:packages(title), bundle:bundles(title)")
    .eq("id", id)
    .maybeSingle();
  if (!data) notFound();
  const order = data as unknown as {
    id: string;
    amount: number;
    discount_amount: number;
    status: "pending" | "paid" | "rejected";
    paid_at: string | null;
    confirmed_at: string | null;
    bundle_id: string | null;
    package: { title: string } | null;
    bundle: { title: string } | null;
  };
  const orderNo = order.id.slice(0, 8).toUpperCase();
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

  if (order.status === "rejected") {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
        <p className="mx-auto grid size-12 place-items-center rounded-full bg-red-100 text-2xl text-red-700">!</p>
        <h1 className="mt-4 text-xl font-bold">Pembayaran belum kami terima</h1>
        <p className="mt-2 text-sm text-slate-600">
          Pembayaran untuk {item} (No. order {orderNo}) tidak ditemukan sehingga pesanan dibatalkan. Bila kamu sudah
          membayar, hubungi admin dengan menyertakan bukti transfer dan nomor order ini.
        </p>
        <Link href="/dashboard" className="mt-6 block rounded-lg bg-brand-600 py-2.5 font-semibold text-white hover:bg-brand-700">
          Kembali ke dashboard
        </Link>
      </div>
    );
  }

  if (order.confirmed_at) {
    const deadline = new Date(new Date(order.confirmed_at).getTime() + 86_400_000);
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
        <p className="mx-auto grid size-12 place-items-center rounded-full bg-amber-100 text-2xl text-amber-700">⏳</p>
        <h1 className="mt-4 text-xl font-bold">Menunggu verifikasi admin</h1>
        <p className="mt-2 text-sm text-slate-600">
          Konfirmasi pembayaran {item} sebesar {rupiah(order.amount)} sudah kami terima. Admin akan memeriksa
          pembayaranmu dan membuka akses paling lambat <strong>{fmt(deadline)} WIB</strong>.
        </p>
        <p className="mt-2 text-xs text-slate-500">No. order {orderNo} · Kamu akan menerima notifikasi setelah diverifikasi.</p>
        <Link href="/notifikasi" className="mt-6 block rounded-lg bg-brand-600 py-2.5 font-semibold text-white hover:bg-brand-700">
          Lihat notifikasi
        </Link>
        <Link href="/dashboard" className="mt-3 block text-sm font-medium text-brand-600 hover:underline">
          Kembali ke dashboard
        </Link>
      </div>
    );
  }

  if (isMayarConfigured()) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <p className="text-sm text-slate-500">Pembayaran untuk</p>
        <h1 className="text-lg font-bold">{item}</h1>
        <Amount amount={order.amount} discount={order.discount_amount} />
        <p className="mt-1 text-xs text-slate-500">No. order {orderNo}</p>

        <ol className="mt-5 list-decimal space-y-1 pl-5 text-sm text-slate-600">
          <li>Tekan <strong>Bayar sekarang</strong> untuk membuka halaman pembayaran Mayar.</li>
          <li>Pilih metode pembayaran yang kamu inginkan, lalu selesaikan pembayarannya.</li>
          <li>Kembali ke halaman ini. Akses paket terbuka otomatis setelah pembayaran diterima.</li>
        </ol>

        {typeof error === "string" && (
          <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {messageForCode(error)}
          </p>
        )}

        <form action={payWithMayar.bind(null, order.id)} className="mt-6">
          <SubmitButton
            pendingText="Membuka pembayaran…"
            className="w-full rounded-lg bg-accent-400 py-2.5 font-bold text-brand-900 hover:bg-accent-300 disabled:opacity-60"
          >
            Bayar sekarang
          </SubmitButton>
        </form>
        {/* Muat ulang penuh agar status dicek lagi ke Mayar. */}
        <a href={`/bayar/${order.id}`} className="mt-3 block text-center text-sm font-medium text-brand-600 hover:underline">
          Sudah bayar? Cek status
        </a>
      </div>
    );
  }

  const qr = qrisImage(order.amount);
  if (!qr) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <p className="text-sm text-slate-500">Pembayaran untuk</p>
        <h1 className="text-lg font-bold">{item}</h1>
        <Amount amount={order.amount} discount={order.discount_amount} />
        <p role="alert" className="mt-5 rounded-lg bg-accent-50 px-3 py-2 text-sm text-brand-900">
          {messageForCode("PAYMENT_UNAVAILABLE")}
        </p>
        <p className="mt-2 text-xs text-slate-500">No. order {orderNo}</p>
      </div>
    );
  }
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <p className="text-sm text-slate-500">Pembayaran untuk</p>
      <h1 className="text-lg font-bold">{item}</h1>
      <Amount amount={order.amount} discount={order.discount_amount} />

      <div className="mt-5 rounded-xl border border-slate-200 p-4">
        <p className="mb-2 text-center text-sm font-bold tracking-widest text-slate-700">QRIS</p>
        <Image
          src={qr}
          alt={`Kode QRIS sebesar ${rupiah(order.amount)}`}
          width={900}
          height={900}
          priority
          className="mx-auto h-auto w-full max-w-64"
        />
        <p className="mt-2 text-center text-xs text-slate-500">No. order {orderNo}</p>
        <a href={qr} download className="mt-1 block text-center text-xs font-medium text-brand-600 hover:underline">
          Unduh gambar QRIS
        </a>
      </div>

      <ol className="mt-5 list-decimal space-y-1 pl-5 text-sm text-slate-600">
        <li>Buka aplikasi e-wallet atau mobile banking yang mendukung QRIS.</li>
        <li>Pindai kode di atas (atau unggah gambarnya), pastikan nominalnya {rupiah(order.amount)}.</li>
        <li>Setelah membayar, tekan tombol <strong>Konfirmasi pembayaran</strong> di bawah.</li>
        <li>Admin memverifikasi dan membuka akses paket paling lambat 1×24 jam.</li>
      </ol>

      {typeof error === "string" && (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {messageForCode(error)}
        </p>
      )}

      <form action={confirmPayment.bind(null, order.id)} className="mt-6">
        <button type="submit" className="w-full rounded-lg bg-accent-400 py-2.5 font-bold text-brand-900 hover:bg-accent-300">
          Konfirmasi pembayaran
        </button>
      </form>
      <p className="mt-2 text-center text-xs text-slate-500">Tekan hanya setelah pembayaran berhasil.</p>
    </div>
  );
}

const fmt = (d: Date) =>
  new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" }).format(d);

/** Nominal tagihan; bila ada diskon acara (Tryout Akbar), tampilkan harga awal yang dicoret. */
function Amount({ amount, discount }: { amount: number; discount: number }) {
  return (
    <div className="mt-3">
      {discount > 0 && (
        <p className="text-sm text-slate-500">
          <span className="line-through">{rupiah(amount + discount)}</span>{" "}
          <span className="rounded-full bg-accent-100 px-2 py-0.5 text-xs font-bold text-brand-900">
            Diskon Tryout Akbar {Math.round((discount / (amount + discount)) * 100)}% (−{rupiah(discount)})
          </span>
        </p>
      )}
      <p className="text-3xl font-extrabold tabular-nums text-brand-700">{rupiah(amount)}</p>
    </div>
  );
}
