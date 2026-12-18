import { DAY_NAMES } from "@/lib/data/clinic-insights";
import { waitSeverity } from "@/lib/utils";

const ORDER = [1, 2, 3, 4, 5, 6, 0]; // Monday first
const CELL: Record<string, string> = { short: "bg-emerald-200", moderate: "bg-amber-300", long: "bg-rose-400", unknown: "bg-stone-100" };
const hourLabel = (h: number) => (h === 0 ? "12a" : h === 12 ? "12p" : h < 12 ? `${h}a` : `${h - 12}p`);

/**
 * Average posted wait by local day and hour, from recorded readings. Cells
 * without enough readings stay blank (clinics are mostly closed then, or we
 * haven't seen enough of that hour yet).
 */
export function BusyHeatmap({ cells }: { cells: { day: number; hour: number; n: number; avg: number }[] }) {
  const map = new Map(cells.map((c) => [c.day * 24 + c.hour, c]));
  const hours = [...new Set(cells.map((c) => c.hour))];
  const first = Math.min(...hours);
  const last = Math.max(...hours);
  const range = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  return (
    <div className="overflow-x-auto -mx-4 px-4">
      <div className="min-w-[560px]">
        <div className="grid gap-[2px]" style={{ gridTemplateColumns: `40px repeat(${range.length}, 1fr)` }}>
          <div />
          {range.map((h) => (
            <div key={`h${h}`} className="pb-1 text-center text-[10px] text-ink/45">
              {hourLabel(h)}
            </div>
          ))}
          {ORDER.map((d) => [
            <div key={`d${d}`} className="flex items-center text-xs font-medium text-ink/60">
              {DAY_NAMES[d].slice(0, 3)}
            </div>,
            ...range.map((h) => {
              const c = map.get(d * 24 + h);
              return (
                <div
                  key={`${d}-${h}`}
                  className={`h-7 rounded-sm ${c ? CELL[waitSeverity(c.avg)] : "bg-stone-50"}`}
                  title={c ? `${DAY_NAMES[d]} ${hourLabel(h)}: about ${Math.round(c.avg)} min (${c.n} readings)` : `${DAY_NAMES[d]} ${hourLabel(h)}: not enough readings`}
                />
              );
            }),
          ])}
        </div>
        <div className="mt-3 flex flex-wrap gap-4 text-xs text-ink/60">
          <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm bg-emerald-200" /> Under 30 min</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm bg-amber-300" /> 30–59 min</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm bg-rose-400" /> 1 hour or more</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm bg-stone-50 border border-line" /> Not enough readings</span>
        </div>
      </div>
    </div>
  );
}
