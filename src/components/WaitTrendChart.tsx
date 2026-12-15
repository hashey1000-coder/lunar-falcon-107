import type { WaitReading } from "@/lib/data/clinics";
import { formatWaitTime, waitSeverity, SEVERITY_HEX } from "@/lib/utils";

// A static, server-rendered SVG of recent readings: the published range as a
// band, its midpoint as a line. No client state, so nothing to hydrate.

function fmtTick(dateStr: string, tz: string): string {
  const iso = /[zZ]$/.test(dateStr) ? dateStr : dateStr.replace(" ", "T") + "Z";
  return new Date(iso).toLocaleString("en-US", { weekday: "short", hour: "numeric", timeZone: tz });
}

export function WaitTrendChart({ readings, clinicName, tz }: { readings: WaitReading[]; clinicName: string; tz: string }) {
  const points = readings
    .filter((r) => r.status === "open" && r.wait_low !== null && r.wait_high !== null)
    .slice()
    .sort((a, b) => a.scraped_at.localeCompare(b.scraped_at))
    .map((r) => ({ t: r.scraped_at, lo: r.wait_low as number, hi: r.wait_high as number }));
  if (points.length < 3) return null;

  const W = 800;
  const H = 240;
  const padL = 44;
  const padR = 16;
  const padT = 16;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const t0 = new Date(points[0].t.replace(" ", "T") + "Z").getTime();
  const t1 = new Date(points[points.length - 1].t.replace(" ", "T") + "Z").getTime();
  const span = Math.max(t1 - t0, 1);
  const dataMax = Math.max(...points.map((p) => p.hi));
  const dataMin = Math.min(...points.map((p) => p.lo));
  const yMax = Math.max(30, Math.ceil((dataMax * 1.15) / 10) * 10);

  const x = (t: string) => padL + ((new Date(t.replace(" ", "T") + "Z").getTime() - t0) / span) * plotW;
  const y = (v: number) => padT + (1 - v / yMax) * plotH;

  const band =
    points.map((p, i) => `${i === 0 ? "M" : "L"} ${x(p.t).toFixed(1)} ${y(p.hi).toFixed(1)}`).join(" ") +
    " " +
    [...points].reverse().map((p) => `L ${x(p.t).toFixed(1)} ${y(p.lo).toFixed(1)}`).join(" ") +
    " Z";
  const mid = points.map((p, i) => `${i === 0 ? "M" : "L"} ${x(p.t).toFixed(1)} ${y((p.lo + p.hi) / 2).toFixed(1)}`).join(" ");
  const last = points[points.length - 1];
  const lastColor = SEVERITY_HEX[waitSeverity((last.lo + last.hi) / 2)];
  const tickIdx = [0, Math.floor((points.length - 1) / 2), points.length - 1];
  const hours = Math.round(span / 3_600_000);
  const windowLabel = hours >= 44 ? `${Math.round(hours / 24)} days` : `${Math.max(hours, 1)} hours`;

  return (
    <div>
      <p className="text-sm text-ink/60 mb-3">
        Highest posted {formatWaitTime(dataMax)} · lowest {formatWaitTime(dataMin)} across {points.length} readings while
        the clinic was posting a wait (last {windowLabel}).
      </p>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-auto"
        role="img"
        aria-label={`Chart of ${clinicName}'s posted wait estimates over the last ${windowLabel}, from ${formatWaitTime(dataMin)} to ${formatWaitTime(dataMax)}.`}
      >
        {[0, Math.round(yMax / 2), yMax].map((val) => (
          <g key={val}>
            <line x1={padL} y1={y(val)} x2={W - padR} y2={y(val)} stroke="#efeae2" strokeWidth="1" />
            <text x={padL - 8} y={y(val) + 4} textAnchor="end" fill="#8a849a" style={{ fontSize: "12px" }}>
              {val}
            </text>
          </g>
        ))}
        <path d={band} fill="#5b21b6" opacity="0.14" />
        <path d={mid} fill="none" stroke="#5b21b6" strokeWidth="2.25" strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={x(last.t)} cy={y((last.lo + last.hi) / 2)} r="5" fill={lastColor} />
        {tickIdx.map((idx, i) => (
          <text
            key={`${idx}-${i}`}
            x={x(points[idx].t)}
            y={H - 10}
            textAnchor={i === 0 ? "start" : i === tickIdx.length - 1 ? "end" : "middle"}
            fill="#8a849a"
            style={{ fontSize: "12px" }}
          >
            {fmtTick(points[idx].t, tz)}
          </text>
        ))}
      </svg>
      <div className="mt-2 flex items-center gap-5 text-xs text-ink/55">
        <span className="flex items-center gap-1.5">
          <span className="w-4 h-2.5 bg-brand/15 inline-block rounded-sm" /> Posted range
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-4 h-0.5 bg-brand inline-block rounded" /> Middle of range
        </span>
        <span>Minutes</span>
      </div>
    </div>
  );
}
