import { getT } from "@/i18n/server";
import type { Metadata } from "next";
import Link from "next/link";
import { loadFarm } from "@/server/page";
import { harvestReport } from "@/server/operations";
import { farmOptions } from "@/server/options";
import { can } from "@/domain/permissions";
import { todayIn } from "@/domain/dates";
import { cropLabel } from "@/domain/crops";
import { Hint, PageHeader } from "@/components/ui";
import { HarvestForm } from "@/components/Forms";

export async function generateMetadata(): Promise<Metadata> {
  const tr = await getT();
  return { title: tr("Harvests") };
}

export default async function Harvests({ params, searchParams }: { params: Promise<{ farmId: string }>; searchParams: Promise<{ from?: string; to?: string }> }) {
  const tr = await getT();
  const { farmId } = await params;
  const { from, to } = await searchParams;
  const { user, db, role, farm } = await loadFarm(farmId);
  const today = todayIn(farm.timezone);
  const rep = await harvestReport(db, user.id, farmId, from, to);
  const opts = await farmOptions(db, farmId);
  return (
    <div>
      <PageHeader title={tr("Harvests")} guide="harvests" description={tr("What came in from each batch.")} />
      <div className="grid gap-8 xl:grid-cols-[1fr_420px]">
        <div className="space-y-8">
          <section>
            <form className="mb-4 flex flex-wrap items-end gap-3" method="get">
              <div><label className="label" htmlFor="from">{tr("From")}</label><input id="from" name="from" type="date" className="input" defaultValue={from} /></div>
              <div><label className="label" htmlFor="to">{tr("To")}</label><input id="to" name="to" type="date" className="input" defaultValue={to} /></div>
              <button className="btn btn-secondary" type="submit">{tr("Show")}</button>
              {(from || to) && <Link href={`/farms/${farmId}/harvests`} className="btn btn-ghost">{tr("All time")}</Link>}
            </form>
            <h2 className="mb-3 font-display text-2xl font-semibold text-forest-900">{tr("Totals by crop")}</h2>
            {rep.totals.length === 0 ? (
              <p className="card p-5 text-sm text-muted">{tr("No harvests recorded")}{from || to ? tr(" in this period") : tr(" yet")}.</p>
            ) : (
              <div className="card overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-paper text-left text-xs uppercase tracking-wide text-muted">
                    <tr><th className="px-4 py-2">{tr("Crop")}</th><th className="px-4 py-2 text-right">{tr("Total")}</th><th className="px-4 py-2 text-right">{tr("Entries")}</th></tr>
                  </thead>
                  <tbody>
                    {rep.totals.map((t) => (
                      <tr key={`${t.crop_name}|${t.crop_variety}|${t.unit}`} className="border-t border-line">
                        <td className="px-4 py-2">{tr(cropLabel({ name: t.crop_name, variety: t.crop_variety }))}</td>
                        <td className="px-4 py-2 text-right font-semibold">{Math.round(t.total * 1000) / 1000} {tr(t.unit)}</td>
                        <td className="px-4 py-2 text-right">{t.entries}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          {rep.recent.length > 0 && (
            <section>
              <h2 className="mb-3 font-display text-2xl font-semibold text-forest-900">{tr("Entries")}</h2>
              <div className="card overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-paper text-left text-xs uppercase tracking-wide text-muted">
                    <tr><th className="px-4 py-2">{tr("Date")}</th><th className="px-4 py-2">{tr("Batch")}</th><th className="px-4 py-2 text-right">{tr("Quantity")}</th><th className="px-4 py-2">{tr("Grade")}</th><th className="px-4 py-2">{tr("By")}</th></tr>
                  </thead>
                  <tbody>
                    {rep.recent.map((h) => (
                      <tr key={h.id} className="border-t border-line">
                        <td className="px-4 py-2">{tr.date(h.harvested_on)}</td>
                        <td className="px-4 py-2"><Link className="text-forest-700 underline" href={`/farms/${farmId}/batches/${h.planting_id}`}>{h.batch_code}</Link> · {tr(cropLabel({ name: h.crop_name, variety: h.crop_variety }))}</td>
                        <td className="px-4 py-2 text-right font-semibold">{h.quantity} {tr(h.unit)}</td>
                        <td className="px-4 py-2">{h.grade ?? "—"}</td>
                        <td className="px-4 py-2 text-muted">{h.recorded_by_name ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
        {can(role, "harvests.record") && (
          <aside>
            <div className="card p-5 xl:sticky xl:top-8">
              <h2 className="mb-1 font-display text-xl font-semibold text-forest-900">{tr("Record a harvest")}</h2>
              <Hint className="mb-4">{tr("Pick the batch it came from. Pressing the button twice by accident only records it once.")}</Hint>
              <HarvestForm farmId={farmId} today={today} batches={opts.batches} />
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
