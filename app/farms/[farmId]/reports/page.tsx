import { getT } from "@/i18n/server";
import type { Metadata } from "next";
import Link from "next/link";
import { loadFarm } from "@/server/page";
import { farmReport } from "@/server/reports";
import { applicationReport } from "@/server/fertiliser";
import { isIsoDate, todayIn } from "@/domain/dates";
import { Hint, PageHeader } from "@/components/ui";

export async function generateMetadata(): Promise<Metadata> {
  const tr = await getT();
  return { title: tr("Reports") };
}
const r2 = (x: number) => Math.round(x * 100) / 100;

export default async function Reports({ params, searchParams }: { params: Promise<{ farmId: string }>; searchParams: Promise<{ from?: string; to?: string }> }) {
  const tr = await getT();
  const { farmId } = await params;
  const sp = await searchParams;
  const { user, db, farm } = await loadFarm(farmId);
  const today = todayIn(farm.timezone);
  const from = sp.from && isIsoDate(sp.from) ? sp.from : `${today.slice(0, 4)}-01-01`;
  const to = sp.to && isIsoDate(sp.to) ? sp.to : `${today.slice(0, 4)}-12-31`;
  const r = await farmReport(db, user.id, farmId, from, to);
  const fert = await applicationReport(db, user.id, farmId, { from, to });
  const qs = `from=${from}&to=${to}`;
  const t = r.tasks;
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");
  const statuses = ["planned", "growing", "harvesting", "finished", "failed"];
  const maxHa = Math.max(1, ...r.yieldByBlock.filter((y) => y.perHectare).map((y) => y.perHectare!));
  return (
    <div className="max-w-6xl">
      <PageHeader title={tr("Reports")} guide="reports" description={tr("How the season is going, from your own records.")} />
      <form method="get" className="mb-6 flex flex-wrap items-end gap-3">
        <div><label className="label" htmlFor="from">{tr("From")}</label><input id="from" name="from" type="date" className="input" defaultValue={from} /></div>
        <div><label className="label" htmlFor="to">{tr("To")}</label><input id="to" name="to" type="date" className="input" defaultValue={to} /></div>
        <button className="btn btn-secondary" type="submit">{tr("Show")}</button>
      </form>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card p-5">
          <h2 className="font-display text-xl font-semibold text-forest-900">{tr("Harvest by crop")}</h2>
          {r.harvestByCrop.length === 0 ? <p className="mt-2 text-sm text-muted">{tr("No harvests in this period.")}</p> : (
            <table className="mt-3 w-full text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-muted"><tr><th className="py-1">{tr("Crop")}</th><th className="py-1 text-right">{tr("Total")}</th><th className="py-1 text-right">{tr("Batches")}</th></tr></thead>
              <tbody>{r.harvestByCrop.map((h) => <tr key={h.label + h.unit} className="border-t border-line"><td className="py-1.5">{tr(h.label)}</td><td className="py-1.5 text-right font-semibold">{r2(h.total)} {tr(h.unit)}</td><td className="py-1.5 text-right">{h.batches}</td></tr>)}</tbody>
            </table>
          )}
          <a className="mt-3 inline-block text-sm font-medium text-forest-700 underline" href={`/farms/${farmId}/reports/export?type=harvests&${qs}`}>{tr("Download harvest CSV")}</a>
        </section>

        <section className="card p-5">
          <h2 className="font-display text-xl font-semibold text-forest-900">{tr("Yield per hectare by block")}</h2>
          {r.yieldByBlock.length === 0 ? <p className="mt-2 text-sm text-muted">{tr("No harvests from batches with a block in this period.")}</p> : (
            <ul className="mt-3 space-y-3 text-sm">
              {r.yieldByBlock.map((y) => (
                <li key={y.block_id + y.unit}>
                  <div className="flex justify-between gap-2"><span>{tr(y.name)}</span><span className="font-semibold">{y.perHectare !== null ? tr("{0} {1}/ha", [y.perHectare, y.unit]) : `${r2(y.total)} ${y.unit}`}</span></div>
                  {y.perHectare !== null ? (
                    <div className="mt-1 h-2 rounded-full bg-paper" aria-hidden="true"><div className="h-2 rounded-full bg-forest-500" style={{ width: `${(y.perHectare / maxHa) * 100}%` }} /></div>
                  ) : (
                    <p className="text-xs text-muted">{tr("Add the block's area (Workbook → Blocks, or draw it on the map) to see per hectare.")}</p>
                  )}
                </li>
              ))}
            </ul>
          )}
          <a className="mt-3 inline-block text-sm font-medium text-forest-700 underline" href={`/farms/${farmId}/reports/export?type=yield&${qs}`}>{tr("Download yield CSV")}</a>
          <Hint className="mt-3">{tr("Per hectare = total harvested ÷ the block's whole area. Units are never mixed.")}</Hint>
        </section>

        <section className="card p-5">
          <h2 className="font-display text-xl font-semibold text-forest-900">{tr("Fertiliser applied by block")}</h2>
          {fert.byBlock.length === 0 ? <p className="mt-2 text-sm text-muted">{tr("No fertiliser applications recorded in this period.")}</p> : (
            <div className="overflow-x-auto">
              <table className="mt-3 w-full text-sm">
                <thead className="text-left text-xs uppercase tracking-wide text-muted"><tr><th className="py-1">{tr("Block")}</th><th className="py-1 text-right">{tr("N kg")}</th><th className="py-1 text-right">{tr("P₂O₅ kg")}</th><th className="py-1 text-right">{tr("K₂O kg")}</th><th className="py-1 text-right">{tr("Per hectare")}</th></tr></thead>
                <tbody>
                  {fert.byBlock.map((b) => (
                    <tr key={b.id} className="border-t border-line">
                      <td className="py-1.5">{tr(b.label)}</td>
                      <td className="py-1.5 text-right font-semibold">{r2(b.n)}</td>
                      <td className="py-1.5 text-right font-semibold">{r2(b.p)}</td>
                      <td className="py-1.5 text-right font-semibold">{r2(b.k)}</td>
                      <td className="py-1.5 text-right">{b.perHa ? `${b.perHa.n} · ${b.perHa.p} · ${b.perHa.k}` : <span className="text-muted">{tr("no area")}</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm font-medium">
            <a className="text-forest-700 underline" href={`/farms/${farmId}/reports/export?type=fertiliser&${qs}`}>{tr("Download fertiliser CSV")}</a>
            <Link className="text-forest-700 underline" href={`/farms/${farmId}/fertiliser?${qs}`}>{tr("Per batch and per product")}</Link>
          </p>
          <Hint className="mt-3">{tr("Nutrients = product weight × the analysis on its label.")}{" "}{fert.total.unknown > 0 ? tr("{0} liquid application{1} left out because the product has no density.", [fert.total.unknown, fert.total.unknown === 1 ? tr(" is") : tr("s are")]) : tr("Per hectare uses the block's whole area.")}</Hint>
        </section>

        <section className="card p-5">
          <h2 className="font-display text-xl font-semibold text-forest-900">{tr("Tasks due in this period")}</h2>
          <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
            <div><dt className="text-muted">{tr("Due")}</dt><dd className="text-2xl font-semibold">{t.due}</dd></div>
            <div><dt className="text-muted">{tr("Done")}</dt><dd className="text-2xl font-semibold">{t.done} <span className="text-sm font-normal text-muted">({tr(pct(t.done, t.due))})</span></dd></div>
            <div><dt className="text-muted">{tr("Done on time")}</dt><dd className="text-2xl font-semibold">{tr(pct(t.on_time, t.done))}</dd></div>
            <div><dt className="text-muted">{tr("Overdue, still open")}</dt><dd className={`text-2xl font-semibold ${t.open_overdue ? "text-clay" : ""}`}>{t.open_overdue}</dd></div>
          </dl>
        </section>

        <section className="card p-5">
          <h2 className="font-display text-xl font-semibold text-forest-900">{tr("Batches planted in this period")}</h2>
          <ul className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
            {statuses.map((s) => <li key={s} className="rounded-xl bg-paper p-3"><p className="first-letter:uppercase text-muted">{tr(s)}</p><p className="text-xl font-semibold">{r.batchesByStatus[s] ?? 0}</p></li>)}
          </ul>
        </section>

        {r.money && (
          <section className="card p-5 lg:col-span-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-display text-xl font-semibold text-forest-900">{tr("Money")}</h2>
              <Link className="text-sm font-medium text-forest-700 underline" href={`/farms/${farmId}/money?${qs}`}>{tr("Open Sales & costs →")}</Link>
            </div>
            <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-4">
              {([["Sales", r.money.revenue], ["Received", r.money.collected], ["Costs", r.money.expenses], ["Sales minus costs", r.money.net]] as const).map(([l, v]) => (
                <div key={l}><dt className="text-muted">{tr(l)}</dt><dd className={`text-2xl font-semibold ${v < 0 ? "text-red-700" : ""}`}>{tr.money(v, r.money!.currency)}</dd></div>
              ))}
            </dl>
            {r.money.byCategory.length > 0 && (
              <p className="mt-3 text-sm text-muted">{tr("Biggest costs:")}{" "}{r.money.byCategory.slice(0, 4).map((c) => `${c.category} ${tr.money(c.total, r.money!.currency)}`).join(" · ")}</p>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
