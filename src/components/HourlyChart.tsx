import type { HourStat } from "@/lib/data/clinics";
import { waitSeverity, SEVERITY_HEX } from "@/lib/utils";

function hourLabel(h: number): string {
  if (h === 0) return "12a";
  if (h === 12) return "12p";
  return h < 12 ? `${h}a` : `${h - 12}p`;
}

/**
 * Typical posted wait by hour of day (local clinic time): the average middle
 * of the posted range across every reading we've recorded in that hour.
 * Hours with too few readings are left out rather than guessed.
 */
export function HourlyChart({
  stats,
  minN = 3,
  clinicName,
  unit = "minutes",
}: {
  stats: HourStat[];
  minN?: number;
  clinicName: string;
  /** "people" for a patients-in-line count (no time-based colors). */
  unit?: "minutes" | "people";
}) {
  const people = unit === "people";
  const usable = stats.filter((s) => s.n >= minN);
  if (usable.length < 4) return null;
  const byHour = new Map(usable.map((s) => [s.hour, s]));
  const hours = usable.map((s) => s.hour);
  const first = Math.min(...hours);
  const last = Math.max(...hours);
  const range = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  const max = Math.max(people ? 5 : 30, ...usable.map((s) => s.avg));
  const fmt = (v: number) => (people ? `${v < 10 ? v.toFixed(1).replace(/\.0$/, "") : Math.round(v)} in line` : `${Math.round(v)} min`);
  const quietest = [...usable].sort((a, b) => a.avg - b.avg)[0];
  const busiest = [...usable].sort((a, b) => b.avg - a.avg)[0];
  const total = usable.reduce((a, s) => a + s.n, 0);

  const W = 800;
  const H = 200;
  const padB = 26;
  const padT = 18;
  const bw = W / range.length;

  return (
    <div>
      <p className="text-sm text-ink/60 mb-3">
        Usually {people ? "quietest" : "shortest"} around <strong className="text-ink">{hourLabel(quietest.hour).replace("a", " AM").replace("p", " PM")}</strong>{" "}
        (about {fmt(quietest.avg)}) and {people ? "busiest" : "longest"} around{" "}
        <strong className="text-ink">{hourLabel(busiest.hour).replace("a", " AM").replace("p", " PM")}</strong> (about{" "}
        {fmt(busiest.avg)}), based on {total} readings.
      </p>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label={people ? `Typical number of patients in line at ${clinicName} by hour of day` : `Typical posted wait at ${clinicName} by hour of day`}>
        {range.map((h, i) => {
          const s = byHour.get(h);
          const bh = s ? Math.max(2, (s.avg / max) * (H - padB - padT)) : 0;
          return (
            <g key={h}>
              {s && (
                <>
                  <rect x={i * bw + bw * 0.14} y={H - padB - bh} width={bw * 0.72} height={bh} rx="4" fill={people ? SEVERITY_HEX.unknown : SEVERITY_HEX[waitSeverity(s.avg)]} opacity="0.85" />
                  <text x={i * bw + bw / 2} y={H - padB - bh - 4} textAnchor="middle" fill="#5b5670" style={{ fontSize: "11px" }}>
                    {people && s.avg < 10 ? s.avg.toFixed(1).replace(/\.0$/, "") : Math.round(s.avg)}
                  </text>
                </>
              )}
              <text x={i * bw + bw / 2} y={H - 8} textAnchor="middle" fill="#8a849a" style={{ fontSize: "11px" }}>
                {hourLabel(h)}
              </text>
            </g>
          );
        })}
      </svg>
      <p className="mt-1 text-xs text-ink/55">
        {people ? "Average number of patients in line" : "Average middle of the posted range, in minutes,"} by local hour. Hours with fewer than{" "}
        {minN} readings are not shown.
      </p>
    </div>
  );
}
