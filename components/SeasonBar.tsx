import { useT } from "@/i18n/server";
import { barPosition, type Segment } from "@/domain/schedule";

export const MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// Growing stages run from pale sage to deep evergreen; the nursery is wheat, the harvest terracotta.
const STAGE_COLORS = ["#c9d2cc", "#a9bfa0", "#8aa878", "#698743", "#4f7a3c", "#2f6b4f", "#1f5749"];
export function segmentColor(s: Segment) {
  if (s.kind === "nursery") return "#e9c46a";
  if (s.kind === "harvest") return "#c25a33";
  if (s.kind === "growing") return "#698743";
  return STAGE_COLORS[Math.min(s.index, STAGE_COLORS.length - 1)]!;
}

/** The year as a track; each stage is a rounded, lit pill that slides into place. */
export function SeasonBar({ segments, year, today, height = 22, delay = 0 }: { segments: Segment[]; year: number; today?: string; height?: number; delay?: number }) {
  const tr = useT();
  const ys = `${year}-01-01`;
  const ye = `${year}-12-31`;
  const placed = segments.map((s) => ({ s, p: barPosition(s.start, s.end, ys, ye) })).filter((x) => x.p);
  const first = placed[0]?.p;
  const last = placed[placed.length - 1]?.p;
  const t = today && today.startsWith(String(year)) ? barPosition(today, today, ys, ye) : null;
  return (
    <div className="relative w-full" style={{ height }}>
      {first && last && (
        <div
          className="season-shell absolute top-0 h-full"
          style={{ left: `${first.left}%`, width: `${last.left + last.width - first.left}%` }}
          aria-hidden="true"
        >
          {placed.map(({ s, p }, i) => {
            const past = today ? s.end < today : false;
            const current = today ? s.start <= today && s.end >= today : false;
            return (
              <div
                key={i}
                className={`season-seg bar-x absolute top-0 h-full ${current ? "is-current" : ""} ${past ? "is-past" : ""}`}
                style={{ left: `${((p!.left - first.left) / (last.left + last.width - first.left)) * 100}%`, width: `${(p!.width / (last.left + last.width - first.left)) * 100}%`, ["--seg" as string]: segmentColor(s), animationDelay: `${delay + i * 60}ms` }}
                title={`${tr(s.label)}${tr.locale === "fr" ? " : " : ": "}${tr.date(s.start)} – ${tr.date(s.end)}`}
              >
                {p!.width > 8.5 && <span className="season-seg-label">{tr(s.label).replace(/\s*\(.*?\)\s*$/, "")}</span>}
              </div>
            );
          })}
        </div>
      )}
      {t && <span className="sr-only">{tr("Today")}</span>}
    </div>
  );
}

/** Month gridlines, the month header and the today line, laid over a list of SeasonBar rows. */
export function SeasonGrid({ year, today, labelWidth, children }: { year: number; today: string; labelWidth: number; children: React.ReactNode }) {
  const tr = useT();
  const ys = `${year}-01-01`;
  const ye = `${year}-12-31`;
  const months = MONTH_LABELS.map((m, i) => ({ m, left: barPosition(`${year}-${String(i + 1).padStart(2, "0")}-01`, `${year}-${String(i + 1).padStart(2, "0")}-01`, ys, ye)!.left }));
  const t = today.startsWith(String(year)) ? barPosition(today, today, ys, ye) : null;
  return (
    <div className="season-grid" style={{ ["--label-w" as string]: `${labelWidth}px` }}>
      <div className="season-head">
        <div className="season-head-label">{tr("Planting")}</div>
        <div className="relative h-full">
          {months.map(({ m, left }, i) => (
            <span key={m} className={`season-month ${today.slice(5, 7) === String(i + 1).padStart(2, "0") && t ? "is-now" : ""}`} style={{ left: `${left}%` }}>{tr(m)}</span>
          ))}
        </div>
      </div>
      <div className="relative">
        <div className="season-lines" aria-hidden="true">
          {months.map(({ m, left }) => <span key={m} style={{ left: `${left}%` }} />)}
        </div>
        {t && (
          <div className="season-today" style={{ left: `calc(var(--label-w) + (100% - var(--label-w)) * ${t.left / 100})` }} aria-hidden="true">
            <span className="season-today-tag">{tr("Today ·")}{" "}{tr.date(today)}</span>
          </div>
        )}
        {children}
      </div>
    </div>
  );
}
