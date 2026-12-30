import { Card } from "@/components/admin/ui";
import { ShareButton } from "@/components/ShareButton";
import { withRef } from "@/lib/affiliate";
import { applyFlashSale, getFlashSaleSettings, resolveActiveFlashSale } from "@/lib/flash-sale";
import { getBundle, HEMAT_BUNDLE_ID, rupiah } from "@/lib/payments";
import { createClient } from "@/lib/supabase/server";

/** Jumlah tryout premium satuan (terbaru) yang ditampilkan. */
const PROMO_TRYOUTS = 6;

interface PromoItem {
  id: string;
  title: string;
  detail: string;
  price: number;
  path: string;
}

/** Bundel & tryout premium terbaru dengan tautan affiliate, harga setelah Flash Sale, dan komisinya. */
export async function PromoList({ code, rate }: { code: string; rate: number }) {
  const supabase = await createClient();
  const [bundle, hemat, { data }, flashSettings] = await Promise.all([
    getBundle(supabase),
    getBundle(supabase, HEMAT_BUNDLE_ID),
    supabase
      .from("packages")
      .select("id, slug, title, price, duration_minutes, package_sections(question_count)")
      .eq("is_published", true)
      .eq("is_premium", true)
      .eq("is_practice", false)
      .eq("is_event", false)
      .gt("price", 0)
      .order("created_at", { ascending: false })
      .limit(PROMO_TRYOUTS),
    getFlashSaleSettings(),
  ]);
  const flash = resolveActiveFlashSale(flashSettings);
  const tryouts = (data ?? []) as {
    id: string;
    slug: string;
    title: string;
    price: number;
    duration_minutes: number;
    package_sections: { question_count: number }[];
  }[];

  const groups: { heading: string; items: PromoItem[] }[] = [
    {
      heading: "Paket bundel",
      items: [bundle, hemat].flatMap((b) =>
        b && b.packageIds.size > 0
          ? [{ id: b.id, title: b.title, detail: `${b.packageIds.size} tryout premium`, price: b.price, path: "/#paket" }]
          : [],
      ),
    },
    {
      heading: "Tryout premium terbaru",
      items: tryouts.map((p) => ({
        id: p.id,
        title: p.title,
        detail: `${p.package_sections.reduce((n, s) => n + s.question_count, 0)} soal · ${p.duration_minutes} menit`,
        price: p.price,
        path: `/tryout/${p.slug}`,
      })),
    },
  ].filter((g) => g.items.length > 0);
  if (groups.length === 0) return null;

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-semibold">Paket yang bisa kamu promosikan</h2>
        {flash && (
          <span className="rounded-full bg-accent-400 px-2 py-0.5 text-xs font-bold text-brand-950">
            {flash.title} -{flash.discountPercent}%
          </span>
        )}
      </div>
      {groups.map((g) => (
        <section key={g.heading} className="mt-4">
          <h3 className="text-xs font-semibold tracking-wide text-slate-500 uppercase">{g.heading}</h3>
          <ul className="divide-y divide-slate-100">
            {g.items.map((x) => {
              const price = flash ? applyFlashSale(x.price, flash.discountPercent) : x.price;
              return (
                <li key={x.id} className="flex items-center gap-3 py-3">
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="font-semibold">{x.title}</p>
                    <p>
                      <span className="font-bold text-brand-700">{rupiah(price)}</span>
                      {price < x.price && <s className="ml-2 text-xs text-slate-400">{rupiah(x.price)}</s>}
                    </p>
                    <p className="text-slate-500">
                      {x.detail} · komisi{" "}
                      <strong className="text-emerald-700">{rupiah(Math.round((price * rate) / 100))}</strong>
                    </p>
                  </div>
                  <ShareButton
                    path={withRef(x.path, code)}
                    title={`${x.title} AyoASN ${rupiah(price)}`}
                    label="Bagikan"
                    className="shrink-0 rounded-lg border border-brand-600 px-4 py-2 text-sm font-semibold text-brand-700 hover:bg-brand-50"
                  />
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      <p className="mt-2 text-xs text-slate-500">
        {flash && "Harga sudah termasuk Flash Sale yang sedang berlangsung. "}
        Komisi dihitung dari nominal yang dibayar, jadi lebih kecil bila pembeli memakai voucher atau diskon lain.
      </p>
    </Card>
  );
}
