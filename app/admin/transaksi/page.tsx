import type { Metadata } from "next";
import Link from "next/link";
import { Badge, buttonClass, EmptyState, formatDate, inputClass, Notice, PageHeader, Pagination } from "@/components/admin/ui";
import { pageParam, param } from "@/lib/admin/queries";
import { requireAdmin } from "@/lib/auth";
import { PAYMENT_TRIAL, rupiah } from "@/lib/payments";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Transaksi" };

const PAGE_SIZE = 30;

interface AdminOrder {
  id: string;
  amount: number;
  status: "pending" | "paid";
  created_at: string;
  paid_at: string | null;
  item: string | null;
  is_bundle: boolean;
  email: string | null;
  full_name: string | null;
}

export default async function OrdersPage({ searchParams }: PageProps<"/admin/transaksi">) {
  await requireAdmin();
  const sp = await searchParams;
  const q = param(sp.q);
  const page = pageParam(sp.page);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_list_orders", {
    p_search: q || null,
    p_limit: PAGE_SIZE,
    p_offset: (page - 1) * PAGE_SIZE,
  });
  const { total = 0, paid_total = 0, orders = [] } = (data ?? {}) as { total?: number; paid_total?: number; orders?: AdminOrder[] };

  return (
    <>
      <PageHeader title="Transaksi" description="Semua pembelian paket oleh peserta." />
      {PAYMENT_TRIAL && (
        <div className="mb-4">
          <Notice tone="info">Mode uji coba aktif: transaksi lunas di sini berasal dari simulasi, bukan pembayaran sungguhan.</Notice>
        </div>
      )}

      <form className="mb-4 flex gap-2">
        <input name="q" defaultValue={q} placeholder="Cari email, nama, atau ID order…" aria-label="Cari transaksi" className={inputClass} />
        <button type="submit" className={buttonClass.secondary}>
          Cari
        </button>
      </form>

      {error && <Notice tone="error">Gagal memuat transaksi.</Notice>}
      <p className="mb-2 text-sm text-slate-500">
        {total.toLocaleString("id-ID")} transaksi · total lunas {rupiah(paid_total)}
      </p>
      {!error && orders.length === 0 ? (
        <EmptyState>Belum ada transaksi.</EmptyState>
      ) : (
        <ul className="divide-y rounded-2xl border border-slate-200 bg-white shadow-sm">
          {orders.map((o) => (
            <li key={o.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">
                  {o.item ?? "(paket dihapus)"} {o.is_bundle && <Badge tone="brand">Bundel</Badge>}
                </p>
                <p className="truncate text-xs text-slate-500">
                  {o.full_name || "(tanpa nama)"} · {o.email} · {formatDate(o.created_at, true)} · No.{" "}
                  {o.id.slice(0, 8).toUpperCase()}
                </p>
              </div>
              <span className="font-semibold tabular-nums">{rupiah(o.amount)}</span>
              {o.status === "paid" ? (
                <Badge tone="green">Lunas {formatDate(o.paid_at)}</Badge>
              ) : (
                <Badge tone="amber">Menunggu</Badge>
              )}
            </li>
          ))}
        </ul>
      )}
      <Pagination
        page={page}
        pageCount={Math.ceil(total / PAGE_SIZE)}
        hrefFor={(p) => `/admin/transaksi?${new URLSearchParams({ ...(q ? { q } : {}), page: String(p) })}`}
      />
      <p className="mt-6 text-xs text-slate-500">
        Akses paket dari transaksi lunas terlihat di <Link href="/admin/pengguna" className="text-brand-600 hover:underline">Pengguna & Akses</Link>.
      </p>
    </>
  );
}
