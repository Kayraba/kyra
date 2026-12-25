import { useId } from "react";
import { useT } from "@/i18n/server";
// Small, dependency-free SVG charts with an accessible data table behind each.
// Bars are pill-capped, filled with a soft vertical gradient and grow into place one after
// another; the peak period is highlighted. Motion is switched off by prefers-reduced-motion.


export function BarChart({
  title,
  labels,
  series,
  format: formatIn,
  height = 180,
  max: maxIn,
  stacked = false,
}: {
  title: string;
  labels: string[];
  series: { name: string; color: string; values: number[] }[];
  format?: (v: number) => string;
  height?: number;
  max?: number;
  stacked?: boolean;
}) {
  const tr = useT();
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const format = formatIn ?? ((v: number) => v.toLocaleString(tr.intl));
  const totals = labels.map((_, i) => series.reduce((a, s) => a + (s.values[i] ?? 0), 0));
  const max = maxIn ?? Math.max(1, ...(stacked ? totals : series.flatMap((s) => s.values)));
  const n = labels.length;
  const W = 640;
  const H = height;
  const pad = { l: 8, r: 8, t: 14, b: 24 };
  const plotH = H - pad.t - pad.b;
  const groupW = (W - pad.l - pad.r) / n;
  const gap = stacked ? 0 : 3;
  const barW = stacked ? Math.max(4, groupW * 0.62) : Math.max(4, (groupW * 0.66 - gap * (series.length - 1)) / series.length);
  const peak = stacked ? totals.indexOf(Math.max(...totals)) : series[0] ? series[0].values.indexOf(Math.max(...series[0].values)) : -1;
  const grads = series.map((s, j) => ({ id: `kg${uid}-${j}`, color: s.color }));
  const sep = tr.locale === "fr" ? " : " : ": ";
  const top = totals.indexOf(Math.max(0, ...totals));
  const summary =
    top >= 0 && (totals[top] ?? 0) > 0
      ? tr("Highest: {0}{1}{2}.", [tr(labels[top]!), sep, tr(format(totals[top]!))]) + " " + tr("Total: {0}.", [tr(format(totals.reduce((a, b) => a + b, 0)))])
      : tr("No values yet.");
  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full overflow-visible" role="img" aria-labelledby={`${uid}-t ${uid}-d`}>
        <title id={`${uid}-t`}>{tr(title)}</title>
        <desc id={`${uid}-d`}>{summary}</desc>
        <defs>
          {grads.map((g) => (
            <linearGradient key={g.id} id={g.id} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={g.color} stopOpacity={0.78} />
              <stop offset="100%" stopColor={g.color} stopOpacity={1} />
            </linearGradient>
          ))}
        </defs>
        {[0.25, 0.5, 0.75, 1].map((f) => {
          const y = pad.t + plotH * (1 - f);
          return <line key={f} x1={pad.l} x2={W - pad.r} y1={y} y2={y} stroke="#17332b" strokeOpacity={0.08} strokeWidth={1} strokeDasharray={f === 1 ? undefined : "2 5"} />;
        })}
        <line x1={pad.l} x2={W - pad.r} y1={H - pad.b} y2={H - pad.b} stroke="#17332b" strokeOpacity={0.14} strokeWidth={1} />
        {labels.map((lab, i) => {
          const isPeak = i === peak && (totals[i] ?? 0) > 0;
          let base = H - pad.b;
          const stackTop = stacked ? series.reduce((top, s, j) => ((s.values[i] ?? 0) > 0 ? j : top), -1) : -1;
          return (
            <g key={`${lab}-${i}`} className="chart-group">
              {isPeak && <rect x={pad.l + i * groupW + 2} y={pad.t - 6} width={groupW - 4} height={plotH + 10} rx={10} fill="#17332b" fillOpacity={0.035} />}
              {series.map((s, j) => {
                const v = s.values[i] ?? 0;
                const h = (plotH * v) / max;
                const x = stacked ? pad.l + i * groupW + (groupW - barW) / 2 : pad.l + i * groupW + (groupW - barW * series.length - gap * (series.length - 1)) / 2 + j * (barW + gap);
                const y = stacked ? base - h : H - pad.b - h;
                if (stacked) base -= h;
                const r = Math.min(barW / 2, 6);
                const rounded = !stacked || j === stackTop;
                // A stacked segment only rounds its top edge: draw it as a path so the join below stays flush.
                const d = rounded
                  ? `M${x},${y + h} V${y + r} a${r},${r} 0 0 1 ${r},-${r} H${x + barW - r} a${r},${r} 0 0 1 ${r},${r} V${y + h} Z`
                  : `M${x},${y} H${x + barW} V${y + h} H${x} Z`;
                return (
                  <path key={s.name} d={d} fill={`url(#${grads[j]!.id})`} className="bar-y" style={{ animationDelay: `${i * 35 + j * 20}ms`, transformOrigin: `${x}px ${H - pad.b}px` }} opacity={h > 0 ? 1 : 0}>
                    <title>{`${tr(lab)} · ${tr(s.name)}${sep}${format(v)}`}</title>
                  </path>
                );
              })}
              {isPeak && (
                <text x={pad.l + i * groupW + groupW / 2} y={H - pad.b - plotH * (totals[i]! / max) - 7} textAnchor="middle" fontSize={11} fontWeight={600} fill="#1f5749" className="fade-in" style={{ animationDelay: "0.6s" }}>
                  {tr(format(totals[i]!))}
                </text>
              )}
              {(n <= 14 || i % Math.ceil(n / 13) === 0) && (
                <text x={pad.l + i * groupW + groupW / 2} y={H - 7} textAnchor="middle" fontSize={11} fill={isPeak ? "#17332b" : "#6b6a63"} fontWeight={isPeak ? 700 : 500}>
                  {tr(lab)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {series.length > 1 && (
        <figcaption className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
          {series.map((s) => (
            <span key={s.name} className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: s.color }} />
              {tr(s.name)}
            </span>
          ))}
        </figcaption>
      )}
      <details className="chart-data no-print mt-2">
        <summary className="text-xs font-semibold text-forest-700">{tr("Show the numbers")}</summary>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-left text-xs tabular">
            <caption className="sr-only">{tr(title)}</caption>
            <thead>
              <tr className="border-b border-line text-muted">
                <th scope="col" className="py-1 pr-3 font-semibold">{tr("Period")}</th>
                {series.map((s) => <th key={s.name} scope="col" className="py-1 pr-3 text-right font-semibold">{tr(s.name)}</th>)}
              </tr>
            </thead>
            <tbody>
              {labels.map((l, i) => (
                <tr key={`${l}-${i}`} className="border-b border-line/60">
                  <th scope="row" className="py-1 pr-3 font-medium text-forest-900">{tr(l)}</th>
                  {series.map((s) => <td key={s.name} className="py-1 pr-3 text-right text-ink">{tr(format(s.values[i] ?? 0))}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

export function HBar({ items, format }: { items: { label: string; value: number; sub?: string }[]; format: (v: number) => string }) {
  const tr = useT();
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <ul className="space-y-3 text-sm stagger">
      {items.map((i, idx) => (
        <li key={i.label}>
          <div className="flex justify-between gap-2">
            <span className="truncate font-medium text-forest-900">{tr(i.label)}</span>
            <span className="font-semibold tabular text-ink">{tr(format(i.value))}</span>
          </div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-cream-200" aria-hidden="true">
            <div className="track-fill bar-x h-full rounded-full" style={{ width: `${(i.value / max) * 100}%`, animationDelay: `${idx * 60}ms` }} />
          </div>
          {i.sub && <p className="mt-1 text-xs text-muted">{tr(i.sub)}</p>}
        </li>
      ))}
    </ul>
  );
}
