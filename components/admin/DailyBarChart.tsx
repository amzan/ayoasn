// Bar chart satu seri (tanpa pustaka). Satu warna → tanpa legenda; judul menamai seri.
// Tooltip per batang saat hover/fokus, dan tabel tersembunyi untuk pembaca layar.
const BAR = "#5f45e2"; // brand-400: lolos uji lightness band & kontras ≥ 3:1 terhadap putih

export function DailyBarChart({
  data,
  valueLabel,
}: {
  data: { date: string; value: number }[];
  valueLabel: string;
}) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const fmt = (iso: string, opts: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("id-ID", { ...opts, timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));

  return (
    <figure>
      <div className="relative h-44" aria-hidden="true">
        {/* Garis bantu: puncak & tengah (resesif) */}
        <div className="absolute inset-x-0 top-0 border-t border-dashed border-slate-200">
          <span className="absolute -top-2.5 right-0 bg-white pl-1 text-[11px] text-slate-400 tabular-nums">{max}</span>
        </div>
        <div className="absolute inset-x-0 top-1/2 border-t border-dashed border-slate-100" />
        <div className="absolute inset-x-0 bottom-0 border-t border-slate-300" />
        <div className="absolute inset-0 flex items-end gap-0.5 pr-6">
          {data.map((d) => (
            <div key={d.date} tabIndex={0} className="group relative flex h-full flex-1 items-end outline-none">
              <div
                className="w-full rounded-t-[4px] transition-opacity group-hover:opacity-80"
                style={{ height: `${(d.value / max) * 100}%`, minHeight: d.value > 0 ? 2 : 0, background: BAR }}
              />
              <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-md bg-slate-900 px-2 py-1 text-xs text-white shadow group-hover:block group-focus:block">
                {fmt(d.date, { weekday: "short", day: "numeric", month: "short" })}:{" "}
                <span className="font-semibold tabular-nums">{d.value}</span> {valueLabel}
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="mt-1 flex gap-0.5 pr-6 text-[11px] text-slate-400" aria-hidden="true">
        {data.map((d, i) => (
          <span key={d.date} className="flex-1 text-center tabular-nums">
            {i % 2 === data.length % 2 ? fmt(d.date, { day: "numeric", month: "numeric" }) : ""}
          </span>
        ))}
      </div>
      <table className="sr-only">
        <caption>{valueLabel} per hari</caption>
        <thead>
          <tr>
            <th>Tanggal</th>
            <th>Jumlah</th>
          </tr>
        </thead>
        <tbody>
          {data.map((d) => (
            <tr key={d.date}>
              <td>{fmt(d.date, { dateStyle: "long" })}</td>
              <td>{d.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
