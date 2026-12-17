import { DAY_NAMES, type DayStat } from "@/lib/data/clinic-insights";
import { waitSeverity, SEVERITY_HEX } from "@/lib/utils";

const ORDER = [1, 2, 3, 4, 5, 6, 0]; // Monday first

/** Average posted figure by day of week (local clinic time), from the last 14 days. */
export function DayOfWeekChart({ stats, clinicName, unit = "minutes" }: { stats: DayStat[]; clinicName: string; unit?: "minutes" | "people" }) {
  const people = unit === "people";
  const byDay = new Map(stats.map((s) => [s.day, s]));
  const max = Math.max(people ? 5 : 30, ...stats.map((s) => s.avg));
  const fmt = (v: number) => (people ? `${v < 10 ? v.toFixed(1).replace(/\.0$/, "") : Math.round(v)} in line` : `${Math.round(v)} min`);
  const busiest = [...stats].sort((a, b) => b.avg - a.avg)[0];
  const quietest = [...stats].sort((a, b) => a.avg - b.avg)[0];
  const W = 700;
  const H = 180;
  const padB = 24;
  const padT = 18;
  const bw = W / 7;
  return (
    <div>
      <p className="text-sm text-ink/60 mb-3">
        {people ? "Busiest" : "Longest"} on average on <strong className="text-ink">{DAY_NAMES[busiest.day]}</strong> (about {fmt(busiest.avg)});{" "}
        {people ? "quietest" : "shortest"} on <strong className="text-ink">{DAY_NAMES[quietest.day]}</strong> (about {fmt(quietest.avg)}).
      </p>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label={`Average ${people ? "number in line" : "posted wait"} at ${clinicName} by day of week`}>
        {ORDER.map((d, i) => {
          const s = byDay.get(d);
          const bh = s ? Math.max(2, (s.avg / max) * (H - padB - padT)) : 0;
          return (
            <g key={d}>
              {s && (
                <>
                  <rect x={i * bw + bw * 0.18} y={H - padB - bh} width={bw * 0.64} height={bh} rx="5" fill={people ? SEVERITY_HEX.unknown : SEVERITY_HEX[waitSeverity(s.avg)]} opacity="0.85" />
                  <text x={i * bw + bw / 2} y={H - padB - bh - 4} textAnchor="middle" fill="#5b5670" style={{ fontSize: "12px" }}>
                    {people && s.avg < 10 ? s.avg.toFixed(1).replace(/\.0$/, "") : Math.round(s.avg)}
                  </text>
                </>
              )}
              <text x={i * bw + bw / 2} y={H - 6} textAnchor="middle" fill="#8a849a" style={{ fontSize: "12px" }}>
                {DAY_NAMES[d].slice(0, 3)}
              </text>
            </g>
          );
        })}
      </svg>
      <p className="mt-1 text-xs text-ink/55">
        {people ? "Average number of patients in line" : "Average middle of the posted range, in minutes,"} while the clinic was posting, over the
        last 14 days. Days with fewer than 3 readings are not shown.
      </p>
    </div>
  );
}
