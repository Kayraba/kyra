import { getT } from "@/i18n/server";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { loadFarm } from "@/server/page";
import { seasonPlan } from "@/server/cropbook";
import { farmOptions } from "@/server/options";
import { can } from "@/domain/permissions";
import { CropArt, artStageFor } from "@/components/CropArt";
import { SeasonBar, SeasonGrid, segmentColor } from "@/components/SeasonBar";
import { SuccessionPlanner } from "@/components/SuccessionPlanner";
import { EmptyState, Hint, PageHeader } from "@/components/ui";

export async function generateMetadata(): Promise<Metadata> {
  const tr = await getT();
  return { title: tr("Season plan") };
}

export default async function Season({ params, searchParams }: { params: Promise<{ farmId: string }>; searchParams: Promise<{ year?: string }> }) {
  const tr = await getT();
  const { farmId } = await params;
  const { year: y } = await searchParams;
  const { user, db, role } = await loadFarm(farmId);
  const plan = await seasonPlan(db, user.id, farmId);
  const year = /^\d{4}$/.test(y ?? "") ? Number(y) : Number(plan.today.slice(0, 4));
  const ys = `${year}-01-01`;
  const ye = `${year}-12-31`;
  const rows = plan.rows.filter((r) => r.sowing && r.sowing <= ye && (r.end ?? "9999-12-31") >= ys);
  const unplanned = plan.rows.filter((r) => !r.sowing);
  // One group per crop, its successions in sowing order, with what the group adds up to.
  const groups = [...new Set(rows.map((r) => r.cropId))].map((cropId) => {
    const mine = rows.filter((r) => r.cropId === cropId);
    const units = new Set(mine.filter((r) => r.plannedHarvestQty).map((r) => r.yieldUnit ?? ""));
    const harvest = units.size === 1 ? tr("{0} {1} planned", [Math.round(mine.reduce((a, r) => a + (r.plannedHarvestQty ?? 0), 0)).toLocaleString(tr.intl), [...units][0]]).replace("  ", " ") : "";
    return {
      cropId,
      label: mine[0]!.label,
      rows: mine,
      plants: mine.every((r) => !r.quantityUnit || r.quantityUnit === "plants") ? mine.reduce((a, r) => a + (r.quantity ?? 0), 0) : 0,
      harvest,
      revenue: mine.reduce((a, r) => a + (r.plannedRevenue ?? 0), 0),
    };
  });
  const opts = await farmOptions(db, farmId);
  const cur = plan.farm.currency;
  const base = `/farms/${farmId}`;
  return (
    <div>
      <PageHeader
        title={tr("Season plan")}
        guide="season"
        description={tr("Every planting on one calendar, from nursery to harvest.")}
        actions={
          <nav className="flex items-center gap-2" aria-label={tr("Year")}>
            <Link className="btn btn-secondary btn-sm" href={`?year=${year - 1}`} aria-label={tr("Previous year")}><ChevronLeft className="h-4 w-4" /></Link>
            <span className="font-semibold">{year}</span>
            <Link className="btn btn-secondary btn-sm" href={`?year=${year + 1}`} aria-label={tr("Next year")}><ChevronRight className="h-4 w-4" /></Link>
          </nav>
        }
      />
      {rows.length === 0 ? (
        <EmptyState title={tr("Nothing planned for {0} yet", [year])}>{tr("Use “Plan plantings” below, or add batches in the Workbook with a sowing or planting date.")}</EmptyState>
      ) : (
        <section className="card overflow-x-auto px-4 pb-4 pt-6" aria-label={tr("Plantings")}>
          <div className="min-w-[960px]">
            <SeasonGrid year={year} today={plan.today} labelWidth={320}>
              {groups.map((g, gi) => (
              <details key={g.cropId} open className="season-group">
                <summary className="season-group-head list-none">
                  <ChevronRight className="season-group-caret h-4 w-4 flex-none text-muted" aria-hidden="true" />
                  <span className="font-display text-[0.98rem] font-semibold text-ink">{tr(g.label)}</span>
                  <span className="text-xs text-muted">
                    {g.rows.length}{" "}{tr("planting")}{g.rows.length === 1 ? "" : "s"}
                    {g.plants ? tr(" · {0} plants", [g.plants.toLocaleString(tr.intl)]) : ""}
                    {g.harvest ? ` · ${g.harvest}` : ""}
                    {g.revenue ? tr(" · {0} planned", [tr.money(g.revenue, cur)]) : ""}
                  </span>
                </summary>
              <ul>
                {g.rows.map((r, si) => {
                  const idx = gi * 3 + si;
                  const cur_i = r.segments.findIndex((s) => s.start <= plan.today && s.end >= plan.today);
                  return (
                    <li key={r.id} className="season-row">
                      <div className="flex min-w-0 items-center gap-2.5 pr-4">
                        <CropArt kind={r.art as never} stage={cur_i >= 0 ? artStageFor(cur_i, r.segments.length) : r.sowing! > plan.today ? 0 : 5} size={44} title={tr(r.label)} />
                        <div className="min-w-0 text-sm">
                          <Link href={`${base}/batches/${r.id}`} className="font-semibold text-forest-900 hover:underline">{r.code} · {tr(r.label)}</Link>{g.rows.length > 1 && <span className="ml-1.5 rounded-full bg-paper px-1.5 py-0.5 text-[0.68rem] font-semibold text-muted tabular" title={tr("Succession {0} of {1}", [si + 1, g.rows.length])}>{si + 1}/{g.rows.length}</span>}
                          <p className="truncate text-xs text-muted">
                            {r.block ?? tr("No block")}{r.quantity ? ` · ${r.quantity} ${r.quantityUnit ?? ""}` : ""}{r.harvestStart ? tr(" · harvest {0}", [tr.date(r.harvestStart)]) : ""}
                          </p>
                          {(r.plannedHarvest || r.plannedRevenue !== null || r.openTasks) && (
                            <p className="truncate text-xs text-muted">
                              {r.plannedHarvest ? tr("Plan {0}", [r.plannedHarvest]) : ""}{r.plannedRevenue !== null ? ` · ${tr.money(r.plannedRevenue, cur)}` : ""}
                              {r.actualRevenue ? tr(" · sold {0}", [tr.money(r.actualRevenue, cur)]) : ""}{r.openTasks ? tr(" · {0} open", [r.openTasks]) : ""}
                            </p>
                          )}
                        </div>
                      </div>
                      <details className="group min-w-0">
                        <summary className="cursor-pointer list-none rounded-full focus-visible:outline-2" aria-label={tr("{0} dates", [r.code])}>
                          <SeasonBar segments={r.segments} year={year} today={plan.today} delay={idx * 40} />
                        </summary>
                        <ol className="mt-2 flex flex-wrap gap-1.5 text-xs">
                          {r.segments.map((sg, i) => (
                            <li key={i} className="rounded-full border border-line bg-white px-2 py-0.5">
                              <span className="mr-1.5 inline-block h-2 w-2 rounded-full align-middle" style={{ background: segmentColor(sg) }} aria-hidden="true" />
                              <strong>{tr(sg.label)}</strong> · {tr.date(sg.start)} – {tr.date(sg.end)}
                            </li>
                          ))}
                        </ol>
                      </details>
                    </li>
                  );
                })}
              </ul>
              </details>
              ))}
            </SeasonGrid>
            <div className="mt-4 flex flex-wrap items-center gap-4 text-xs text-muted">
              <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-wheat" />{" "}{tr("Nursery")}</span>
              <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-5 rounded-full bg-gradient-to-r from-[#c9d2cc] to-[#1f5749]" />{" "}{tr("Growth stages")}</span>
              <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-clay" />{" "}{tr("Harvest")}</span>
              <span className="inline-flex items-center gap-1.5"><span className="inline-block h-3 w-0.5 bg-clay" />{" "}{tr("Today")}</span>
              <span>{tr("Click a bar to see every stage with its dates.")}</span>
            </div>
          </div>
        </section>
      )}
      {unplanned.length > 0 && <Hint className="mt-3">{unplanned.length === 1 ? tr("1 batch has no sowing or planting date and isn't shown: {0}.", [unplanned.map((u) => u.code).join(", ")]) : tr("{0} batches have no sowing or planting date and aren't shown: {1}.", [unplanned.length, unplanned.map((u) => u.code).join(", ")])}</Hint>}
      {plan.showMoney && <Hint className="mt-2">{tr("Planned figures use each crop's expected yield per plant and planned price (Workbook → Crops) — your own estimates, not forecasts.")}</Hint>}

      {can(role, "records.edit") && (
        <section className="mt-8" aria-labelledby="plan">
          <h2 id="plan" className="mb-3 font-display text-2xl font-semibold text-forest-900">{tr("Plan plantings (successions)")}</h2>
          <div className="card p-5"><SuccessionPlanner farmId={farmId} crops={opts.crops} blocks={opts.blocks} today={plan.today} /></div>
        </section>
      )}
    </div>
  );
}
