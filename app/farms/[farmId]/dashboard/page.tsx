import { getT } from "@/i18n/server";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { loadFarm } from "@/server/page";
import { dashboard } from "@/server/season";
import { BarChart } from "@/components/Charts";
import { MONTH_LABELS } from "@/components/SeasonBar";
import { CropArt } from "@/components/CropArt";
import { Hint, PageHeader } from "@/components/ui";

export async function generateMetadata(): Promise<Metadata> {
  const tr = await getT();
  return { title: tr("Dashboard") };
}

export default async function Dashboard({ params, searchParams }: { params: Promise<{ farmId: string }>; searchParams: Promise<{ year?: string }> }) {
  const tr = await getT();
  const { farmId } = await params;
  const { year: y } = await searchParams;
  const { user, db, farm } = await loadFarm(farmId);
  const nowYear = Number(new Intl.DateTimeFormat("en-CA", { timeZone: farm.timezone, year: "numeric" }).format(new Date()));
  const year = /^\d{4}$/.test(y ?? "") ? Number(y) : nowYear;
  const d = await dashboard(db, user.id, farmId, year);
  const m = (v: number) => tr.money(v, d.currency);
  const kpis: [string, string, string][] = [
    ["Plantings", String(d.kpis.plantings), `Batches growing at some point in ${year}`],
    ...(d.showMoney ? ([["Planned revenue", m(d.kpis.plannedRevenue ?? 0), "From your expected yields and prices, in the months it's harvested"], ["Sold so far", m(d.kpis.actualRevenue ?? 0), `Recorded sales in ${year}`]] as [string, string, string][]) : []),
    ["Open tasks", String(d.kpis.openTasks), "Across the farm"],
  ];
  const peakIdx = d.revenueByMonth.reduce((best, r, i, a) => (r.planned > a[best]!.planned ? i : best), 0);
  const plannedTotal = d.revenueByMonth.reduce((s, r) => s + r.planned, 0);
  const peakShare = plannedTotal ? d.revenueByMonth[peakIdx]!.planned / plannedTotal : 0;
  return (
    <div>
      <PageHeader
        title={tr("Dashboard")}
        guide="dashboard"
        description={tr("The season at a glance.")}
        actions={
          <nav className="flex items-center gap-2" aria-label={tr("Year")}>
            <Link className="btn btn-secondary btn-sm" href={`?year=${year - 1}`} aria-label={tr("Previous year")}><ChevronLeft className="h-4 w-4" /></Link>
            <span className="font-semibold">{year}</span>
            <Link className="btn btn-secondary btn-sm" href={`?year=${year + 1}`} aria-label={tr("Next year")}><ChevronRight className="h-4 w-4" /></Link>
          </nav>
        }
      />
      <dl className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map(([l, v, help]) => (
          <div key={l} className="card p-4" title={tr(help)}><dt className="text-xs font-semibold uppercase tracking-wide text-muted">{tr(l)}</dt><dd className="mt-1 font-display text-2xl font-semibold text-forest-900">{tr(v)}</dd></div>
        ))}
      </dl>
      <div className="grid gap-6 xl:grid-cols-2">
        {d.showMoney && (
          <section className="card p-5" aria-labelledby="rev">
            <h2 id="rev" className="font-display text-xl font-semibold text-forest-900">{tr("Revenue by month")}</h2>
            <BarChart
              title={tr("Planned and actual revenue by month, {0}", [year])}
              labels={MONTH_LABELS}
              series={[
                { name: "Planned", color: "#a9bfa0", values: d.revenueByMonth.map((r) => r.planned) },
                { name: "Sold", color: "#1f5749", values: d.revenueByMonth.map((r) => r.actual) },
              ]}
              format={(v) => m(v)}
            />
            {plannedTotal > 0 && peakShare > 0.3 && (
              <p className="mt-2 text-sm text-clay">{Math.round(peakShare * 100)}{tr("% of planned revenue falls in")}{" "}{tr(MONTH_LABELS[peakIdx])}{tr(". Spreading plantings (successions) would even out the season.")}</p>
            )}
            {plannedTotal === 0 && <Hint className="mt-2">{tr("Add an expected yield per plant and a planned price to your crops (Workbook → Crops) to see planned revenue.")}</Hint>}
          </section>
        )}
        <section className="card p-5" aria-labelledby="occ">
          <h2 id="occ" className="font-display text-xl font-semibold text-forest-900">{tr("Block occupancy by month")}</h2>
          <BarChart title={tr("Share of block space in use by month, {0}", [year])} labels={MONTH_LABELS} series={[{ name: "In use", color: "#1f5749", values: d.occupancy.map((o) => Math.round(o.share * 100)) }]} format={(v) => `${v}%`} max={100} />
          <Hint className="mt-2">{tr("Share of your blocks with something growing in them (from planting to “Block free from”). Low months are space you could still use.")}</Hint>
        </section>
        <section className="card p-5" aria-labelledby="dist">
          <h2 id="dist" className="font-display text-xl font-semibold text-forest-900">{tr("Crop distribution")}</h2>
          {d.distribution.length === 0 ? <p className="mt-2 text-sm text-muted">{tr("No plantings in")}{" "}{year}{" "}{tr("yet.")}</p> : (
            <ul className="mt-3 space-y-3">
              {d.distribution.map((c) => {
                const maxP = Math.max(...d.distribution.map((x) => x.plantings));
                return (
                  <li key={c.label} className="flex items-center gap-3 text-sm">
                    <CropArt kind={c.art as never} stage={5} size={36} />
                    <div className="min-w-0 flex-1">
                      <div className="flex justify-between gap-2"><span className="truncate font-medium">{tr(c.label)}</span><span>{c.plantings}{" "}{tr("planting")}{c.plantings === 1 ? "" : "s"}</span></div>
                      <div className="mt-1 h-2 rounded-full bg-paper" aria-hidden="true"><div className="h-2 rounded-full bg-forest-500" style={{ width: `${(c.plantings / maxP) * 100}%` }} /></div>
                      <p className="mt-0.5 text-xs text-muted">{c.plants ? tr("{0} plants", [c.plants.toLocaleString(tr.intl)]) : tr("no plant count")}{c.areaM2 ? tr(" · about {0} m²", [Math.round(c.areaM2).toLocaleString(tr.intl)]) : ""}{d.showMoney && c.planned ? tr(" · planned {0}", [m(c.planned)]) : ""}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        <section className="card p-5" aria-labelledby="work">
          <h2 id="work" className="font-display text-xl font-semibold text-forest-900">{tr("Workload — next 26 weeks")}</h2>
          <BarChart
            title={tr("Work per week by kind (open tasks and schedule steps)")}
            labels={d.workload.map((w) => tr.date(w.week).replace(/ \d{4}$/, ""))}
            stacked
            series={[
              { name: "Nursery", color: "#e9c46a", values: d.workload.map((w) => w.nursery) },
              { name: "Sowing & planting", color: "#1f5749", values: d.workload.map((w) => w.planting) },
              { name: "Feeding", color: "#8aa878", values: d.workload.map((w) => w.feeding) },
              { name: "Harvest", color: "#c25a33", values: d.workload.map((w) => w.harvest) },
              { name: "Other", color: "#c9d2cc", values: d.workload.map((w) => w.other) },
            ]}
            height={200}
          />
          <Hint className="mt-2">{tr("Weeks starting Monday. Includes open tasks and schedule steps not yet turned into tasks. Busy weeks are a sign to move work earlier or later, or to plan extra hands.")}</Hint>
        </section>
        <section className="card p-5" aria-labelledby="links">
          <h2 id="links" className="font-display text-xl font-semibold text-forest-900">{tr("Plan the season")}</h2>
          <ul className="mt-1 space-y-2 text-sm">
            <li><Link className="font-semibold text-forest-700 underline" href={`/farms/${farmId}/season`}>{tr("Season plan")}</Link>{" "}{tr("— plantings with calendar bars, and succession planting.")}</li>
            <li><Link className="font-semibold text-forest-700 underline" href={`/farms/${farmId}/planning`}>{tr("Planning")}</Link>{" "}{tr("— blocks over time, overlaps and rotation.")}</li>
            <li><Link className="font-semibold text-forest-700 underline" href={`/farms/${farmId}/seeds`}>{tr("Seed order")}</Link>{" "}{tr("— seeds needed for planned batches.")}</li>
            <li><Link className="font-semibold text-forest-700 underline" href={`/farms/${farmId}/crops/library`}>{tr("Crop library")}</Link>{" "}{tr("— add crops with stages and feeding plans.")}</li>
          </ul>
        </section>
      </div>
    </div>
  );
}
