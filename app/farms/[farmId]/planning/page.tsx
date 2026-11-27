import { getT } from "@/i18n/server";
import type { Metadata } from "next";
import Link from "next/link";
import { loadFarm } from "@/server/page";
import { planningData } from "@/server/planning";
import { occupancy } from "@/domain/planning";
import { daysBetween } from "@/domain/dates";
import { Hint, PageHeader } from "@/components/ui";
import { BlockFinder } from "@/components/BlockFinder";
import { PlaceBatch } from "@/components/PlaceBatch";
import { can } from "@/domain/permissions";

export async function generateMetadata(): Promise<Metadata> {
  const tr = await getT();
  return { title: tr("Planning") };
}
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export default async function Planning({ params, searchParams }: { params: Promise<{ farmId: string }>; searchParams: Promise<{ year?: string }> }) {
  const tr = await getT();
  const { farmId } = await params;
  const { year: y } = await searchParams;
  const { user, db, role } = await loadFarm(farmId);
  const d = await planningData(db, user.id, farmId);
  const year = /^\d{4}$/.test(y ?? "") ? Number(y) : Number(d.today.slice(0, 4));
  const ys = `${year}-01-01`;
  const ye = `${year}-12-31`;
  const len = daysBetween(ys, ye) + 1;
  const rows = [...d.blocks.map((b) => ({ id: b.id as string | null, name: b.name })), { id: null, name: "No block set" }];
  const warnIds = new Set(d.warnings.flatMap((w) => [w.a, w.b]));
  const blockName = new Map(d.blocks.map((b) => [b.id, b.name]));
  const todayPos = d.today.startsWith(String(year)) ? (daysBetween(ys, d.today) / len) * 100 : null;
  const base = `/farms/${farmId}`;
  return (
    <div>
      <PageHeader
        title={tr("Planning")}
        guide="planning"
        description={tr("Which batch is in which block through the year, with overlap and rotation warnings.")}
        actions={
          <nav className="flex items-center gap-2" aria-label={tr("Year")}>
            <Link className="btn btn-secondary btn-sm" href={`?year=${year - 1}`} aria-label={tr("Previous year")}>←</Link>
            <span className="font-semibold">{year}</span>
            <Link className="btn btn-secondary btn-sm" href={`?year=${year + 1}`} aria-label={tr("Next year")}>→</Link>
          </nav>
        }
      />
      <section aria-labelledby="tl" className="card mb-8 overflow-x-auto p-4">
        <h2 id="tl" className="sr-only">{tr("Timeline")}</h2>
        <div className="min-w-[760px]">
          <div className="ml-40 grid grid-cols-12 border-b border-line pb-1 text-xs text-muted">{MONTHS.map((m) => <div key={m}>{tr(m)}</div>)}</div>
          {rows.map((row) => {
            const items = d.batches.filter((b) => b.blockId === row.id && occupancy(b)).filter((b) => {
              const o = occupancy(b)!;
              return o.start <= ye && (o.end ?? "9999-12-31") >= ys;
            });
            if (row.id === null && !items.length) return null;
            return (
              <div key={row.id ?? "none"} className="flex border-b border-line/60 py-1.5">
                <div className="w-40 flex-none truncate pr-2 text-sm font-medium" title={tr(row.name)}>{tr(row.name)}</div>
                <div className="relative flex-1" style={{ minHeight: `${Math.max(1, items.length) * 26}px` }}>
                  {todayPos !== null && <div className="absolute inset-y-0 w-px bg-clay/60" style={{ left: `${todayPos}%` }} aria-hidden="true" />}
                  {items.length === 0 && <span className="text-xs text-muted">{tr("free all year")}</span>}
                  {items.map((b, i) => {
                    const o = occupancy(b)!;
                    const s = o.start < ys ? ys : o.start;
                    const e = !o.end || o.end > ye ? ye : o.end;
                    const left = (daysBetween(ys, s) / len) * 100;
                    const width = Math.max(1.2, ((daysBetween(s, e) + 1) / len) * 100);
                    const warn = warnIds.has(b.id);
                    return (
                      <Link
                        key={b.id}
                        href={`${base}/batches/${b.id}`}
                        className={`absolute flex h-[22px] items-center overflow-hidden rounded-md px-2 text-xs font-semibold whitespace-nowrap text-white ${warn ? "bg-clay" : b.status === "finished" || b.status === "failed" ? "bg-forest-200 !text-forest-900" : "bg-forest-600"}`}
                        style={{ left: `${left}%`, width: `${width}%`, top: `${i * 26}px` }}
                        title={`${b.code} · ${b.cropLabel} · ${tr.date(o.start)} → ${o.end ? tr.date(o.end) : tr("no end date")}${warn ? tr(" · has a warning") : ""}`}
                      >
                        {b.code} · {tr(b.cropLabel)}{!o.end ? " ›" : ""}
                      </Link>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
        <p className="mt-3 text-xs text-muted">{tr("Bars run from planting to \"Block free from\" (Workbook). A bar ending in › has no end date (e.g. trees). Orange = has a warning. The thin line is today.")}</p>
      </section>

      {can(role, "records.edit") && d.batches.some((b) => !b.blockId && b.status !== "finished" && b.status !== "failed") && (
        <section className="card mb-8 p-5" aria-labelledby="unplaced">
          <h2 id="unplaced" className="font-display text-xl font-semibold text-forest-900">{tr("Not placed in a block yet")}</h2>
          <p className="mb-3 text-sm text-muted">{tr("Use “Find a free block” below to see which blocks fit, then place each batch.")}</p>
          <ul className="space-y-2">
            {d.batches.filter((b) => !b.blockId && b.status !== "finished" && b.status !== "failed").map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span><span className="font-semibold">{b.code}</span> · {tr(b.cropLabel)}{b.plantedOn ? tr(" · from {0}", [tr.date(b.plantedOn)]) : ""}</span>
                <PlaceBatch farmId={farmId} batchId={b.id} code={b.code} blocks={d.blocks} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid gap-8 xl:grid-cols-2">
        <section>
          <h2 className="mb-3 font-display text-2xl font-semibold text-forest-900">{tr("Warnings")}</h2>
          {d.warnings.length === 0 ? (
            <p className="card p-5 text-sm text-muted">{tr("No overlaps")}{d.rotationYears ? tr(" or rotation problems") : ""}{" "}{tr("found.")}</p>
          ) : (
            <ul className="space-y-2">
              {d.warnings.map((w, i) => (
                <li key={i} className="card border-l-4 border-l-clay p-4 text-sm">
                  <p className="font-semibold">{w.kind === "overlap" ? tr("Overlap") : tr("Rotation")} · {tr(blockName.get(w.blockId))}</p>
                  <p className="mt-1">{tr(w.message)}</p>
                </li>
              ))}
            </ul>
          )}
          <Hint className="mt-3">{tr("An overlap can be fine (rows within one field, intercropping) — it's a reminder to check, not an error. Set the rotation gap in Team & settings.")}</Hint>
          {d.batches.some((b) => !b.plantedOn) && <Hint className="mt-2">{tr("Batches without a planting date are not shown on the timeline.")}</Hint>}
        </section>
        <section>
          <h2 className="mb-3 font-display text-2xl font-semibold text-forest-900">{tr("Find a free block")}</h2>
          <div className="card p-5"><BlockFinder farmId={farmId} families={d.families} today={d.today} rotationYears={d.rotationYears} /></div>
        </section>
      </div>
    </div>
  );
}
