import { useT } from "@/i18n/server";
import { dayLength, type ClimateSummary } from "@/domain/climate";
import type { CropMaturity } from "@/server/climate";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthDay = (md: string | null) => (md ? `${Number(md.slice(3))} ${MONTHS[Number(md.slice(0, 2)) - 1]}` : null);

/** Last year's temperatures by month (bars from the average low to the average high) with the day length drawn over them. */
export function ClimateChart({ climate, latitude }: { climate: ClimateSummary; latitude: number }) {
  const tr = useT();
  const W = 640, H = 220, pad = { l: 34, r: 34, t: 14, b: 26 };
  const known = climate.months.filter((m) => m.tMin !== null && m.tMax !== null);
  const lo = Math.min(0, Math.floor(Math.min(...known.map((m) => m.tMin!)) / 5) * 5);
  const hi = Math.max(10, Math.ceil(Math.max(...known.map((m) => m.tMax!)) / 5) * 5);
  const plotH = H - pad.t - pad.b;
  const colW = (W - pad.l - pad.r) / 12;
  const y = (t: number) => pad.t + plotH * (1 - (t - lo) / (hi - lo));
  const hours = MONTHS.map((_, i) => dayLength(latitude, `${climate.year}-${String(i + 1).padStart(2, "0")}-15`));
  const yh = (h: number) => pad.t + plotH * (1 - h / 24);
  const line = hours.map((h, i) => `${i ? "L" : "M"}${pad.l + colW * (i + 0.5)},${yh(h)}`).join(" ");
  const ticks: number[] = [];
  for (let t = lo; t <= hi; t += (hi - lo) / 5 > 6 ? 10 : 5) ticks.push(t);
  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={tr("Temperatures and day length by month, {0}", [climate.year])}>
        <defs>
          <linearGradient id="clim-bar" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#c25a33" /><stop offset="0.55" stopColor="#e9c46a" /><stop offset="1" stopColor="#8aa878" /></linearGradient>
        </defs>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="#17332b" strokeOpacity={t === 0 ? 0.3 : 0.08} strokeDasharray={t === 0 ? undefined : "2 5"} />
            <text x={pad.l - 6} y={y(t) + 3.5} textAnchor="end" fontSize={10} fill="#6b6a63">{t}°</text>
          </g>
        ))}
        {[6, 12, 18].map((h) => <text key={h} x={W - pad.r + 6} y={yh(h) + 3.5} fontSize={10} fill="#1f5749">{h}h</text>)}
        {climate.months.map((m, i) => {
          if (m.tMin === null || m.tMax === null) return null;
          const x = pad.l + colW * i + colW * 0.24;
          return (
            <g key={m.month}>
              <rect x={x} y={y(m.tMax)} width={colW * 0.52} height={Math.max(3, y(m.tMin) - y(m.tMax))} rx={Math.min(7, colW * 0.26)} fill="url(#clim-bar)" className="bar-y" style={{ animationDelay: `${i * 35}ms`, transformOrigin: `${x}px ${y(m.tMin)}px` }}>
                <title>{tr("{0}: low {1}°C, high {2}°C, mean {3}°C{4}", [MONTHS[i], m.tMin, m.tMax, m.tMean ?? "—", m.frostDays ? tr(", {0} frost days", [m.frostDays]) : ""])}</title>
              </rect>
              {m.frostDays > 0 && <circle cx={pad.l + colW * (i + 0.5)} cy={H - pad.b - 5} r={2.5} fill="#3b82c4"><title>{tr("{0} frost days", [m.frostDays])}</title></circle>}
            </g>
          );
        })}
        <path d={line} fill="none" stroke="#1f5749" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="fade-in" />
        {hours.map((h, i) => <circle key={i} cx={pad.l + colW * (i + 0.5)} cy={yh(h)} r={2.6} fill="#fff" stroke="#1f5749" strokeWidth={1.6}><title>{tr("{0}: {1} hours of daylight", [MONTHS[i], h.toFixed(1)])}</title></circle>)}
        {MONTHS.map((m, i) => <text key={m} x={pad.l + colW * (i + 0.5)} y={H - 7} textAnchor="middle" fontSize={11} fill="#6b6a63" fontWeight={500}>{tr(m)}</text>)}
      </svg>
      <figcaption className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-wheat" />{" "}{tr("Average low to average high (°C)")}</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 rounded-full bg-forest-700" />{" "}{tr("Hours of daylight")}</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[#3b82c4]" />{" "}{tr("Months with frost")}</span>
      </figcaption>
      <div className="sr-only">
        <table>
          <caption>{tr("Temperatures and day length by month,")}{" "}{climate.year}</caption>
          <thead><tr><th>{tr("Month")}</th><th>{tr("Average low °C")}</th><th>{tr("Average high °C")}</th><th>{tr("Frost days")}</th><th>{tr("Hours of daylight")}</th></tr></thead>
          <tbody>{climate.months.map((m, i) => <tr key={m.month}><td>{tr(MONTHS[i])}</td><td>{m.tMin ?? "—"}</td><td>{m.tMax ?? "—"}</td><td>{m.frostDays}</td><td>{hours[i]!.toFixed(1)}</td></tr>)}</tbody>
        </table>
      </div>
    </figure>
  );
}

export function FrostWindow({ climate }: { climate: ClimateSummary }) {
  const tr = useT();
  const last = monthDay(climate.lastFrost);
  const first = monthDay(climate.firstFrost);
  return (
    <dl className="grid grid-cols-2 gap-3 text-sm">
      <div className="rounded-xl bg-paper p-3"><dt className="text-xs text-muted">{tr("Last frost before the season")}</dt><dd className="font-display text-xl font-semibold text-ink">{last ?? tr("None")}</dd></div>
      <div className="rounded-xl bg-paper p-3"><dt className="text-xs text-muted">{tr("First frost after it")}</dt><dd className="font-display text-xl font-semibold text-ink">{first ?? tr("None")}</dd></div>
    </dl>
  );
}

/** Days to maturity by sowing month, shaded by how much longer than the packet it takes. */
export function MaturityTable({ crops }: { crops: CropMaturity[] }) {
  const tr = useT();
  const shade = (days: number | null, packet: number) => {
    if (days === null) return { background: "#f1eee5", color: "#6b6a63" };
    const r = days / packet;
    if (r <= 1.1) return { background: "#dbe6df", color: "#17332b" };
    if (r <= 1.5) return { background: "#eef3ef", color: "#17332b" };
    if (r <= 2.2) return { background: "#fdf6e6", color: "#5c4a12" };
    return { background: "#fbe9dc", color: "#8e3420" };
  };
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] border-separate border-spacing-1 text-sm">
        <caption className="sr-only">{tr("Estimated days to maturity when sown in the middle of each month")}</caption>
        <thead>
          <tr className="text-xs text-muted">
            <th className="text-left font-medium">{tr("Crop")}</th>
            <th className="text-right font-medium">{tr("Packet")}</th>
            {MONTHS.map((m) => <th key={m} className="text-center font-medium">{tr(m)}</th>)}
          </tr>
        </thead>
        <tbody>
          {crops.map((c) => (
            <tr key={c.id}>
              <th scope="row" className="whitespace-nowrap pr-2 text-left font-medium text-forest-900">{tr(c.label)}<span className="ml-1.5 text-xs font-normal text-muted">{c.type === "warm" ? tr("warm-season") : tr("cool-season")}</span></th>
              <td className="pr-1 text-right tabular text-muted">{c.packetDays}</td>
              {c.months.map((m) => (
                <td key={m.month} className="rounded-lg px-1 py-1.5 text-center font-semibold tabular" style={shade(m.days, c.packetDays)} title={m.days === null ? tr("Would not mature within the limit") : tr("{0} days (packet {1})", [m.days, c.packetDays])}>
                  {m.days ?? "—"}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
