import type { SectionStatus } from "@/lib/admin/types";

/** Kelengkapan soal per subtes, mis. "TWK 28/30". */
export function SectionProgress({ sections }: { sections: SectionStatus[] }) {
  if (sections.length === 0) return <span className="text-xs text-red-600">Belum ada subtes</span>;
  return (
    <div className="flex flex-wrap gap-3">
      {sections.map((s) => {
        const done = s.assigned >= s.question_count;
        const pct = Math.min(100, Math.round((s.assigned / s.question_count) * 100));
        return (
          <div key={s.subtest} className="w-28">
            <div className="flex justify-between text-xs">
              <span className="font-semibold text-slate-700">{s.subtest}</span>
              <span className={`tabular-nums ${done ? "text-emerald-700" : "text-amber-700"}`}>
                {s.assigned}/{s.question_count}
              </span>
            </div>
            <div
              className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100"
              role="progressbar"
              aria-label={`Soal ${s.subtest}`}
              aria-valuenow={s.assigned}
              aria-valuemin={0}
              aria-valuemax={s.question_count}
            >
              <div className={`h-full ${done ? "bg-emerald-500" : "bg-amber-400"}`} style={{ width: `${pct}%` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function isComplete(sections: SectionStatus[]): boolean {
  return sections.length > 0 && sections.every((s) => s.assigned >= s.question_count);
}
