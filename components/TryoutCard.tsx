import Link from "next/link";
import { buyBundle, buyPackage } from "@/app/bayar/actions";
import { startExam } from "@/app/ujian/actions";
import { applyFlashSale } from "@/lib/flash-sale";
import { rupiah } from "@/lib/payments";

export interface TryoutCardPackage {
  id: string;
  slug: string;
  title: string;
  is_premium: boolean;
  price: number | null;
  duration_minutes: number;
  package_sections: { question_count: number }[];
}

/** Kartu paket tryout (dashboard & Katalog Tryout): mulai, beli satuan, atau buka lewat bundel. */
export function TryoutCard({
  p,
  locked,
  bundle,
  discountPercent,
  back,
}: {
  p: TryoutCardPackage;
  locked: boolean;
  bundle: { title: string; price: number; packageIds: Set<string> } | null;
  /** Persen Flash Sale yang sedang berjalan; 0 bila tidak ada. */
  discountPercent: number;
  back: string;
}) {
  const sale = (n: number) => rupiah(applyFlashSale(n, discountPercent));
  const inBundle = bundle?.packageIds.has(p.id) ?? false;
  return (
    <li className="flex flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <Link href={`/tryout/${p.slug}`} className="font-semibold hover:text-brand-600 hover:underline">
        {p.title}
      </Link>
      <p className="mt-1 text-xs text-slate-500">
        {p.package_sections.reduce((n, s) => n + s.question_count, 0)} soal · {p.duration_minutes} menit ·{" "}
        {p.is_premium ? (locked && p.price ? `Premium · ${sale(p.price)}` : "Premium") : "Gratis"}
        {locked && p.price && discountPercent > 0 ? <s className="ml-1 text-slate-400">{rupiah(p.price)}</s> : null}
      </p>
      {locked ? (
        <div className="mt-4 space-y-2">
          {p.price ? (
            <form action={buyPackage.bind(null, p.id)}>
              <button type="submit" className="w-full rounded-lg bg-accent-400 py-2 text-sm font-semibold text-brand-900 hover:bg-accent-300">
                Beli {sale(p.price)}
              </button>
            </form>
          ) : null}
          {bundle && inBundle ? (
            <form action={buyBundle}>
              <button
                type="submit"
                className={`w-full rounded-lg py-2 text-sm font-semibold ${
                  p.price ? "border border-brand-600 text-brand-700 hover:bg-brand-50" : "bg-accent-400 text-brand-900 hover:bg-accent-300"
                }`}
              >
                {p.price ? "Atau" : "Buka dengan"} {bundle.title} {sale(bundle.price)}
              </button>
            </form>
          ) : null}
          {!p.price && !inBundle && (
            <p className="rounded-lg bg-slate-100 py-2 text-center text-sm text-slate-500">Hubungi admin untuk akses</p>
          )}
        </div>
      ) : (
        <form action={startExam.bind(null, p.id, back)} className="mt-4">
          <button type="submit" className="w-full rounded-lg bg-brand-600 py-2 text-sm font-semibold text-white">
            Mulai tryout
          </button>
        </form>
      )}
      <div className="mt-2 flex justify-center gap-4 text-xs font-medium text-brand-600">
        <Link href={`/tryout/${p.slug}`} aria-label={`Detail ${p.title}`} className="hover:underline">
          Detail
        </Link>
        <Link href={`/peringkat/${p.id}`} className="hover:underline">
          Lihat peringkat
        </Link>
      </div>
    </li>
  );
}
