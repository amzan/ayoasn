import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AutoDownloadEbook } from "@/components/AutoDownloadEbook";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { SubmitButton } from "@/components/SubmitButton";
import { requireUser } from "@/lib/auth";
import { messageForCode } from "@/lib/errors";
import { syncPendingOrders } from "@/lib/mayar";
import { rupiah } from "@/lib/payments";
import { type PublicPackage, totalQuestions } from "@/lib/public-packages";
import { createClient } from "@/lib/supabase/server";
import { applyVoucher, payWithMayar, removeVoucher } from "../actions";

export const metadata: Metadata = { title: "Pembayaran", robots: { index: false, follow: false } };

type PackageDetail = Pick<PublicPackage, "id" | "title" | "description" | "duration_minutes" | "package_sections">;
const PACKAGE_DETAIL = "id, title, description, duration_minutes, package_sections(subtest, sort_order, question_count, passing_grade)";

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
  const { error, voucher } = await searchParams;
  if (!UUID.test(id)) notFound();
  const user = await requireUser(`/bayar/${id}`);
  // Peserta kembali dari checkout Mayar: lunasi sekarang tanpa menunggu webhook.
  await syncPendingOrders({ userId: user.id, orderId: id });

  // RLS: hanya pemilik order (dan admin) yang bisa membacanya.
  const supabase = await createClient();
  const [{ data }, { data: activeVouchersData }] = await Promise.all([
    supabase
      .from("orders")
      .select(
        "id, amount, discount_amount, voucher_code, voucher_discount_amount, status, created_at, paid_at, confirmed_at, " +
          `package:packages(${PACKAGE_DETAIL}), ` +
          `bundle:bundles(title, grants_new_packages, bundle_packages(package:packages(${PACKAGE_DETAIL})))`,
      )
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("vouchers")
      .select("id, code, description, discount_type, discount_value, ends_at")
      .eq("is_active", true)
      .eq("is_public", true)
      .gt("ends_at", new Date().toISOString())
      .order("created_at", { ascending: false })
      .limit(5),
  ]);
  if (!data) notFound();
  const order = data as unknown as {
    id: string;
    amount: number;
    discount_amount: number;
    voucher_code: string | null;
    voucher_discount_amount: number;
    status: "pending" | "paid" | "rejected";
    paid_at: string | null;
    confirmed_at: string | null;
    package: PackageDetail | null;
    // package null = paket belum terbit (disembunyikan RLS).
    bundle: { title: string; grants_new_packages: boolean; bundle_packages: { package: PackageDetail | null }[] } | null;
  };
  const availableVouchers = (activeVouchersData ?? []) as {
    id: string;
    code: string;
    description: string;
    discount_type: "percent" | "fixed";
    discount_value: number;
    ends_at: string;
  }[];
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
        <AutoDownloadEbook orderId={order.id} />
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

  // Order lama yang dikonfirmasi peserta lewat QRIS manual (sudah tidak dipakai).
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

  const packages = order.bundle ? order.bundle.bundle_packages.flatMap((b) => b.package ?? []) : order.package ? [order.package] : [];
  packages.sort((a, b) => a.title.localeCompare(b.title, "id", { numeric: true }));

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <p className="text-sm text-slate-500">Pembayaran untuk</p>
      <h1 className="text-lg font-bold">{order.bundle?.title ?? order.package?.title ?? "Paket tryout"}</h1>
      <Amount
        amount={order.amount}
        discount={order.discount_amount}
        voucherCode={order.voucher_code}
        voucherDiscount={order.voucher_discount_amount}
      />
      <p className="mt-1 text-xs text-slate-500">No. order {orderNo}</p>

      <ProductDetail packages={packages} isBundle={order.bundle !== null} includesNew={order.bundle?.grants_new_packages ?? false} />

      <section className="mt-5 rounded-xl border border-brand-200 bg-brand-50/50 p-4 text-sm">
        <p className="font-bold text-slate-900">Kode Voucher</p>
        {order.voucher_code ? (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2">
            <div className="text-xs text-emerald-900">
              <strong className="font-extrabold tracking-wide">{order.voucher_code}</strong> aktif (−
              {rupiah(order.voucher_discount_amount)})
            </div>
            <form action={removeVoucher.bind(null, order.id)}>
              <SubmitButton
                pendingText="Menghapus…"
                className="rounded-md border border-emerald-300 bg-white px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
              >
                Hapus
              </SubmitButton>
            </form>
          </div>
        ) : (
          <form action={applyVoucher.bind(null, order.id)} className="mt-2 flex gap-2">
            <input
              name="code"
              type="text"
              maxLength={32}
              placeholder="Masukkan kode voucher…"
              aria-label="Kode voucher"
              className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm uppercase focus:border-brand-500 focus:outline-none"
            />
            <SubmitButton
              pendingText="Cek…"
              className="shrink-0 rounded-lg bg-brand-600 px-4 py-2 text-xs font-bold text-white hover:bg-brand-700"
            >
              Pakai
            </SubmitButton>
          </form>
        )}

        {availableVouchers.length > 0 && !order.voucher_code && (
          <div className="mt-3 space-y-1.5">
            <p className="text-xs font-medium text-slate-600">Voucher tersedia saat ini:</p>
            <ul className="space-y-1.5">
              {availableVouchers.map((v) => (
                <li key={v.id}>
                  <form action={applyVoucher.bind(null, order.id)}>
                    <input type="hidden" name="code" value={v.code} />
                    <button
                      type="submit"
                      className="flex w-full items-center justify-between gap-2 rounded-lg border border-brand-200 bg-white px-3 py-2 text-left text-xs transition hover:border-brand-400 hover:bg-brand-50"
                    >
                      <div className="min-w-0">
                        <span className="font-extrabold tracking-wide text-brand-700">{v.code}</span>
                        {v.description && <p className="truncate text-slate-600">{v.description}</p>}
                      </div>
                      <span className="shrink-0 rounded-full bg-accent-400 px-2 py-0.5 text-[11px] font-bold text-brand-950">
                        {v.discount_type === "percent" ? `−${v.discount_value}%` : `−${rupiah(v.discount_value)}`}
                      </span>
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {voucher === "ok" && order.voucher_code && (
        <p role="status" className="mt-4 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          Voucher <strong>{order.voucher_code}</strong> berhasil diterapkan!
        </p>
      )}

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

const fmt = (d: Date) =>
  new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" }).format(d);

/** Nominal tagihan; tampilkan harga awal dicoret beserta rincian potongan promo/voucher. */
function Amount({
  amount,
  discount,
  voucherCode,
  voucherDiscount,
}: {
  amount: number;
  discount: number;
  voucherCode: string | null;
  voucherDiscount: number;
}) {
  const otherDiscount = Math.max(0, discount - voucherDiscount);
  return (
    <div className="mt-3">
      {discount > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-sm text-slate-500">
          <span className="line-through">{rupiah(amount + discount)}</span>
          {otherDiscount > 0 && (
            <span className="rounded-full bg-accent-100 px-2 py-0.5 text-xs font-bold text-brand-900">
              Diskon Promo (−{rupiah(otherDiscount)})
            </span>
          )}
          {voucherCode && voucherDiscount > 0 && (
            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-900">
              Voucher {voucherCode} (−{rupiah(voucherDiscount)})
            </span>
          )}
        </div>
      )}
      <p className="text-3xl font-extrabold tabular-nums text-brand-700">{rupiah(amount)}</p>
    </div>
  );
}

/** Isi produk yang dibayar: satu tryout, atau semua tryout di dalam bundel. */
function ProductDetail({ packages, isBundle, includesNew }: { packages: PackageDetail[]; isBundle: boolean; includesNew: boolean }) {
  if (packages.length === 0) return null;
  return (
    <section className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
      <h2 className="font-bold">{isBundle ? `Isi paket: ${packages.length} tryout` : "Detail produk"}</h2>
      {!isBundle && packages[0].description && <p className="mt-1 text-slate-600">{packages[0].description}</p>}
      <ul tabIndex={0} aria-label="Daftar tryout" className="mt-2 max-h-64 divide-y divide-slate-200 overflow-y-auto">
        {packages.map((p) => (
          <li key={p.id} className="py-2">
            {isBundle && <p className="font-semibold">{p.title}</p>}
            <p className="text-slate-600">
              {totalQuestions(p)} soal · {p.duration_minutes} menit
            </p>
            <p className="text-xs text-slate-500">
              {[...p.package_sections]
                .sort((a, b) => a.sort_order - b.sort_order)
                .map((s) => `${s.subtest} ${s.question_count}`)
                .join(" · ")}
            </p>
          </li>
        ))}
      </ul>
      <ul className="mt-2 space-y-1 border-t border-slate-200 pt-3 text-slate-700">
        <li>✓ Akses selamanya setelah pembayaran diterima</li>
        <li>✓ Nilai otomatis, pembahasan soal, dan peringkat</li>
        {includesNew && <li>✓ Termasuk tryout yang ditambahkan ke paket ini nanti</li>}
      </ul>
    </section>
  );
}
