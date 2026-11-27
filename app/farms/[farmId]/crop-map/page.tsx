import { getT, useT } from "@/i18n/server";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { loadFarm } from "@/server/page";
import { cropMap, type MapPlanting } from "@/server/cropmap";
import { barPosition } from "@/domain/schedule";
import { EmptyState, Hint, PageHeader } from "@/components/ui";
import { CropArt } from "@/components/CropArt";
import { BedsForm, ClearPlacement, OptimiseButton, PlaceForm } from "@/components/CropMapTools";
import { MONTH_LABELS } from "@/components/SeasonBar";
import type { ArtKind } from "@/domain/library";

export async function generateMetadata(): Promise<Metadata> {
  const tr = await getT();
  return { title: tr("Crop map") };
}

// One colour per plant family, so a family following itself in a bed is easy to see.
const FAMILY_COLOURS = ["#c25a33", "#698743", "#1f5749", "#b8860b", "#7a5c9c", "#2f7a8c", "#a3462a", "#4f7a3c", "#8a6d3b"];
const colourFor = (family: string | null) => {
  if (!family) return "#8b8a82";
  let h = 0;
  for (const ch of family.toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return FAMILY_COLOURS[h % FAMILY_COLOURS.length]!;
};
const pct = (v: number | null) => (v === null ? "—" : `${Math.round(v * 100)}%`);
const ROW = 30;

function Ring({ value }: { value: number | null }) {
  const tr = useT();
  const r = 34, c = 2 * Math.PI * r;
  const v = value ?? 0;
  return (
    <svg viewBox="0 0 84 84" className="h-24 w-24 flex-none" role="img" aria-label={tr("Crop map score {0}", [pct(value)])}>
      <circle cx="42" cy="42" r={r} fill="none" stroke="#f1eee5" strokeWidth="9" />
      <circle cx="42" cy="42" r={r} fill="none" stroke={v >= 0.75 ? "#1f5749" : v >= 0.5 ? "#698743" : "#c25a33"} strokeWidth="9" strokeLinecap="round" strokeDasharray={`${c * v} ${c}`} transform="rotate(-90 42 42)" className="ring-draw" />
      <text x="42" y="47" textAnchor="middle" fontSize="17" fontWeight="600" fill="#2d2a26" style={{ fontFamily: "var(--font-display)" }}>{tr(pct(value))}</text>
    </svg>
  );
}

function Meter({ label, value, detail }: { label: string; value: number | null; detail: string }) {
  const tr = useT();
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-sm"><span className="font-medium text-forest-900">{tr(label)}</span><span className="font-semibold tabular text-ink">{tr(pct(value))}</span></div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-cream-200" aria-hidden="true"><div className="track-fill bar-x h-full rounded-full" style={{ width: `${(value ?? 0) * 100}%` }} /></div>
      <p className="mt-0.5 text-xs text-muted">{tr(detail)}</p>
    </div>
  );
}

export default async function CropMapPage({ params, searchParams }: { params: Promise<{ farmId: string }>; searchParams: Promise<{ year?: string }> }) {
  const tr = await getT();
  const { farmId } = await params;
  const sp = await searchParams;
  const { user, db, farm } = await loadFarm(farmId);
  const thisYear = Number(new Intl.DateTimeFormat("en-CA", { timeZone: farm.timezone, year: "numeric" }).format(new Date()));
  const year = /^\d{4}$/.test(sp.year ?? "") ? Number(sp.year) : thisYear;
  const m = await cropMap(db, user.id, farmId, year);
  const base = `/farms/${farmId}`;
  const ys = `${year}-01-01`, ye = `${year}-12-31`;
  const blockMap = new Map(m.blocks.map((b) => [b.id, b]));
  const months = MONTH_LABELS.map((label, i) => ({ label, left: barPosition(`${year}-${String(i + 1).padStart(2, "0")}-01`, `${year}-${String(i + 1).padStart(2, "0")}-01`, ys, ye)!.left }));
  const todayPos = m.today.startsWith(String(year)) ? barPosition(m.today, m.today, ys, ye) : null;
  const bedded = m.blocks.filter((b) => b.beds > 0);
  const plain = m.blocks.filter((b) => b.beds === 0);
  const issueIds = new Set(m.score.issues.flatMap((i) => [i.a, i.b]));
  const families = [...new Set(m.placed.map((p) => p.family).filter((f): f is string => !!f))].sort();
  const s = m.score;

  return (
    <div>
      <PageHeader
        title={tr("Crop map")}
        description={tr("Every bed through the year: what is in it, what follows what, and how the layout scores.")}
        actions={
          <div className="flex items-center gap-2">
            <Link href={`${base}/crop-map?year=${year - 1}`} className="btn btn-secondary btn-sm" aria-label={tr("Show {0}", [year - 1])}><ChevronLeft className="h-4 w-4" aria-hidden="true" /></Link>
            <span className="font-display text-lg font-semibold tabular text-ink">{year}</span>
            <Link href={`${base}/crop-map?year=${year + 1}`} className="btn btn-secondary btn-sm" aria-label={tr("Show {0}", [year + 1])}><ChevronRight className="h-4 w-4" aria-hidden="true" /></Link>
          </div>
        }
      />
      {m.blocks.length === 0 ? (
        <EmptyState title={tr("No blocks yet")}>{tr("Add your blocks in the")}{" "}<Link className="font-semibold text-forest-700 underline" href={`${base}/workbook?sheet=blocks`}>{tr("Workbook")}</Link>{" "}{tr("or draw them on the")}{" "}<Link className="font-semibold text-forest-700 underline" href={`${base}/map`}>{tr("Farm map")}</Link>{tr(", then divide them into beds here.")}</EmptyState>
      ) : (
        <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
          <div className="min-w-0 space-y-5">
            {bedded.length === 0 && (
              <div className="card p-5 text-sm">
                <p className="font-semibold text-ink">{tr("Divide a block into beds to start the map.")}</p>
                <p className="mt-1 text-muted">{m.canEdit ? tr("Give each block its number of beds below. Plantings can then be put on beds by hand, or all at once with “Find beds”.") : tr("The owner or a manager can set the number of beds in each block.")}</p>
              </div>
            )}
            {bedded.map((b, bi) => {
              const here = m.placed.filter((p) => p.blockId === b.id);
              return (
                <section key={b.id} className="card overflow-hidden" aria-label={tr("{0}, {1} beds", [b.name, b.beds])}>
                  <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
                    <div>
                      <h2 className="font-display text-lg font-semibold text-ink">{tr(b.name)}</h2>
                      <p className="text-xs text-muted">{b.beds}{" "}{tr("bed")}{b.beds === 1 ? "" : "s"} · {here.length}{" "}{tr("planting")}{here.length === 1 ? "" : "s"}{" "}{tr("in")}{" "}{year}</p>
                    </div>
                    {m.canEdit && <BedsForm farmId={farmId} blockId={b.id} beds={b.beds} name={b.name} />}
                  </header>
                  <div className="overflow-x-auto px-4 pb-4">
                    <div className="min-w-[720px]">
                      <div className="cropmap-head">
                        <span className="text-[0.68rem] font-semibold uppercase tracking-[0.08em] text-muted">{tr("Bed")}</span>
                        <div className="relative h-full">{months.map((mo) => <span key={mo.label} className="season-month" style={{ left: `${mo.left}%` }}>{tr(mo.label)}</span>)}</div>
                      </div>
                      <div className="cropmap-body" style={{ height: b.beds * ROW }}>
                        <ol className="cropmap-beds" aria-hidden="true">{Array.from({ length: b.beds }, (_, i) => <li key={i} style={{ height: ROW }}>{i + 1}</li>)}</ol>
                        <div className="cropmap-plot">
                          {months.map((mo) => <span key={mo.label} className="cropmap-line" style={{ left: `${mo.left}%` }} />)}
                          {Array.from({ length: b.beds }, (_, i) => <span key={i} className="cropmap-row" style={{ top: i * ROW, height: ROW }} />)}
                          {todayPos && <span className="cropmap-today" style={{ left: `${todayPos.left}%` }} />}
                          {here.map((p, i) => {
                            const pos = barPosition(p.start!, p.end ?? ye, ys, ye);
                            if (!pos) return null;
                            const beds = p.bedSpan > 1 ? `beds ${p.bedFrom}–${p.bedFrom! + p.bedSpan - 1}` : `bed ${p.bedFrom}`;
                            return (
                              <Link
                                key={p.id}
                                href={`${base}/batches/${p.id}`}
                                className={`cropmap-bar bar-x ${issueIds.has(p.id) ? "has-issue" : ""}`}
                                style={{ left: `${pos.left}%`, width: `${pos.width}%`, top: (p.bedFrom! - 1) * ROW + 3, height: p.bedSpan * ROW - 6, ["--seg" as string]: colourFor(p.family), animationDelay: `${bi * 80 + i * 30}ms` }}
                                title={`${p.code} · ${p.cropLabel} · ${beds} · ${tr.date(p.start!)} – ${p.end ? tr.date(p.end) : tr("still in the ground")}${p.family ? ` · ${p.family}` : ""}`}
                              >
                                <span className="truncate">{tr(p.cropLabel)}</span>
                                <span className="sr-only">, {p.code}, {tr(beds)}, {tr.date(p.start!)}{" "}{tr("to")}{" "}{p.end ? tr.date(p.end) : tr("open")}</span>
                              </Link>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>
                </section>
              );
            })}
            {plain.length > 0 && m.canEdit && (
              <section className="card p-4" aria-labelledby="plain-h">
                <h2 id="plain-h" className="mb-1 font-display text-lg font-semibold text-ink">{tr("Blocks without beds")}</h2>
                <p className="mb-3 text-sm text-muted">{tr("Say how many beds each has to put it on the map.")}</p>
                <ul className="space-y-2">{plain.map((b) => <li key={b.id}><BedsForm farmId={farmId} blockId={b.id} beds={0} name={b.name} /></li>)}</ul>
              </section>
            )}
            {families.length > 0 && (
              <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
                <span className="font-semibold">{tr("Families:")}</span>
                {families.map((f) => <span key={f} className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: colourFor(f) }} />{tr(f)}</span>)}
                <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full ring-2 ring-clay ring-offset-1" style={{ background: "#fff" }} />{tr("Has an issue")}</span>
              </p>
            )}
          </div>

          <aside className="space-y-5">
            <section className="card p-5" aria-labelledby="score-h">
              <div className="flex items-center gap-4">
                <Ring value={s.overall} />
                <div>
                  <h2 id="score-h" className="font-display text-lg font-semibold text-ink">{tr("Crop map score")}</h2>
                  <p className="text-sm text-muted">{s.placement.placed}{" "}{tr("of")}{" "}{s.placement.total}{" "}{tr("plantings on beds")}</p>
                </div>
              </div>
              <div className="mt-4 space-y-3">
                <Meter label={tr("Plantings on beds")} value={s.placement.value} detail={tr("{0} of {1} have a bed.", [s.placement.placed, s.placement.total])} />
                <Meter label={tr("Family rotation")} value={s.rotation.value} detail={s.rotation.checked ? tr("{0} of {1} follow a different family{2}.", [s.rotation.ok, s.rotation.checked, m.rotationYears ? tr(" within {0} year{1}", [m.rotationYears, m.rotationYears === 1 ? "" : "s"]) : ""]) : tr("Nothing follows anything in a bed yet.")} />
                <Meter label={tr("Fertility balance")} value={s.fertility.value} detail={s.fertility.checked ? tr("{0} of {1} don't put a heavy feeder after a heavy feeder.", [s.fertility.ok, s.fertility.checked]) : tr("Needs two library crops in a row in one bed.")} />
                <Meter label={tr("No double-booked beds")} value={s.overlap.value} detail={s.overlap.placed ? tr("{0} of {1} have their beds to themselves.", [s.overlap.clean, s.overlap.placed]) : tr("No plantings on beds yet.")} />
              </div>
              {m.canEdit && bedded.length > 0 && <div className="mt-5"><OptimiseButton farmId={farmId} year={year} unplaced={m.unplaced.filter((p) => p.start).length} /></div>}
            </section>

            {s.issues.length > 0 && (
              <section className="card p-5" aria-labelledby="issues-h">
                <h2 id="issues-h" className="mb-2 font-display text-lg font-semibold text-ink">{tr("To look at (")}{s.issues.length})</h2>
                <ul className="space-y-2 text-sm">
                  {s.issues.slice(0, 12).map((i, k) => (
                    <li key={k} className="rounded-lg bg-paper px-3 py-2">
                      <span className={`chip mr-1.5 ${i.kind === "overlap" ? "chip-danger" : "chip-warn"}`}>{i.kind === "overlap" ? tr("Same bed") : i.kind === "rotation" ? tr("Rotation") : tr("Fertility")}</span>
                      {tr(blockMap.get(i.blockId)?.name)}{tr(", bed")}{" "}{i.bed}: {tr(i.message)}
                    </li>
                  ))}
                </ul>
                {s.issues.length > 12 && <p className="mt-2 text-xs text-muted">{tr("Showing 12 of")}{" "}{s.issues.length}.</p>}
              </section>
            )}

            <section className="card p-5" aria-labelledby="unplaced-h">
              <h2 id="unplaced-h" className="mb-2 font-display text-lg font-semibold text-ink">{tr("Not on a bed (")}{m.unplaced.length})</h2>
              {m.unplaced.length === 0 ? (
                <p className="text-sm text-muted">{tr("Nothing waiting.")}</p>
              ) : (
                <ul className="max-h-[32rem] space-y-3 overflow-y-auto">
                  {m.unplaced.slice(0, 60).map((p: MapPlanting) => (
                    <li key={p.id} className="border-b border-line pb-3 last:border-0 last:pb-0">
                      <div className="flex items-center gap-2">
                        <CropArt kind={p.art as ArtKind | null} stage={p.art ? 3 : 0} size={30} title="" />
                        <div className="min-w-0 text-sm">
                          <Link href={`${base}/batches/${p.id}`} className="font-semibold text-forest-900 hover:underline">{p.code} · {tr(p.cropLabel)}</Link>
                          <p className="truncate text-xs text-muted">{p.start ? `${tr.date(p.start)} – ${p.end ? tr.date(p.end) : tr("open")}` : tr("No planting date")}{p.blockName ? ` · ${p.blockName}` : tr(" · no block")}</p>
                        </div>
                      </div>
                      {m.canEdit && p.start && <PlaceForm farmId={farmId} plantingId={p.id} code={p.code} blocks={m.blocks} blockId={p.blockId} bedSpan={p.bedSpan} />}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {m.canEdit && m.placed.length > 0 && (
              <details className="card p-5">
                <summary className="cursor-pointer font-display text-lg font-semibold text-ink">{tr("Move a planting")}</summary>
                <ul className="mt-3 max-h-72 space-y-2 overflow-y-auto text-sm">
                  {m.placed.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-2">
                      <span className="min-w-0 truncate"><strong>{p.code}</strong> · {tr(blockMap.get(p.blockId!)?.name)}{tr(", bed")}{p.bedSpan > 1 ? `s ${p.bedFrom}–${p.bedFrom! + p.bedSpan - 1}` : ` ${p.bedFrom}`}</span>
                      <ClearPlacement farmId={farmId} plantingId={p.id} code={p.code} />
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-xs text-muted">{tr("Take a planting off its beds, then place it again from the list above.")}</p>
              </details>
            )}
          </aside>
        </div>
      )}
      <Hint className="mt-4">{tr("The score counts four things, each from your own plan: plantings that have a bed, a plant family not following itself in the same bed")}{m.rotationYears ? tr(" within your {0}-year rotation gap", [m.rotationYears]) : tr(" (set a rotation gap in Team & settings to look further back)")}{tr(", a heavy feeder not following a heavy feeder (known for library crops only), and beds not used by two plantings at once. “Find beds” tries many layouts for the plantings without beds and shows the best before anything is saved.")}</Hint>
    </div>
  );
}
