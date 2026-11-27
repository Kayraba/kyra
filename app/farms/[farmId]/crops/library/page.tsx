import { getT } from "@/i18n/server";
import type { Metadata } from "next";
import Link from "next/link";
import { loadFarm } from "@/server/page";
import { farmLibraryKeys } from "@/server/cropbook";
import { LIBRARY } from "@/domain/library";
import { CropArt } from "@/components/CropArt";
import { Hint, PageHeader } from "@/components/ui";

export async function generateMetadata(): Promise<Metadata> {
  const tr = await getT();
  return { title: tr("Crop library") };
}

export default async function Library({ params, searchParams }: { params: Promise<{ farmId: string }>; searchParams: Promise<{ q?: string; family?: string; season?: string }> }) {
  const tr = await getT();
  const { farmId } = await params;
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().toLowerCase().slice(0, 60);
  const families = [...new Set(LIBRARY.map((c) => c.family))].sort();
  const shown = LIBRARY.filter(
    (c) =>
      (!q || `${c.name} ${c.profile.scientific} ${c.family}`.toLowerCase().includes(q)) &&
      (!sp.family || c.family === sp.family) &&
      (!sp.season || c.profile.season === sp.season),
  );
  const filtered = !!(q || sp.family || sp.season);
  const { db } = await loadFarm(farmId);
  const have = await farmLibraryKeys(db, farmId);
  const base = `/farms/${farmId}/crops/library`;
  return (
    <div>
      <Link href={`/farms/${farmId}/crops`} className="mb-3 inline-block text-sm text-forest-700 hover:underline">{tr("Back to crop guides")}</Link>
      <PageHeader
        title={tr("Crop library")}
        guide="library"
        description={tr("Ready-made crop profiles. Nothing is added to your farm until you choose it.")}
      />
      <form method="get" role="search" aria-label={tr("Search the crop library")} className="mb-5 flex flex-wrap items-end gap-2">
        <div className="min-w-[12rem] flex-1">
          <label className="sr-only" htmlFor="lib-q">{tr("Search crops")}</label>
          <input id="lib-q" name="q" defaultValue={sp.q ?? ""} className="input" placeholder={tr("Search crops…")} maxLength={60} />
        </div>
        <div>
          <label className="sr-only" htmlFor="lib-family">{tr("Family")}</label>
          <select id="lib-family" name="family" className="select w-44" defaultValue={sp.family ?? ""}>
            <option value="">{tr("All families")}</option>
            {families.map((f) => <option key={f} value={f}>{tr(f)}</option>)}
          </select>
        </div>
        <div>
          <label className="sr-only" htmlFor="lib-season">{tr("Season")}</label>
          <select id="lib-season" name="season" className="select w-40" defaultValue={sp.season ?? ""}>
            <option value="">{tr("Any season")}</option>
            <option value="warm">{tr("Warm-season")}</option>
            <option value="cool">{tr("Cool-season")}</option>
          </select>
        </div>
        <button type="submit" className="btn btn-secondary">{tr("Filter")}</button>
        {filtered && <Link href={base} className="btn btn-ghost">{tr("Clear")}</Link>}
        <p className="w-full text-sm text-muted" role="status">{shown.length}{" "}{tr("of")}{" "}{LIBRARY.length}{" "}{tr("crops ·")}{" "}{families.length}{" "}{tr("families")}</p>
      </form>
      {shown.length === 0 && <p className="card p-6 text-sm text-muted">{tr("No crop in the library matches. You can still add your own crop in the Workbook.")}</p>}
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {shown.map((c) => (
          <li key={c.key}>
            <Link href={`${base}/${c.key}`} className="card flex h-full flex-col items-center p-5 text-center transition hover:border-forest-200 hover:shadow-md">
              <CropArt kind={c.profile.art} stage={5} size={110} />
              <p className="mt-2 font-display text-xl font-semibold text-forest-900">{tr(c.name)}</p>
              <p className="text-xs italic text-muted">{tr(c.profile.scientific)}</p>
              <p className="mt-1.5 flex flex-wrap justify-center gap-1"><span className="chip chip-muted">{tr(c.family)}</span>{c.profile.season && <span className="chip chip-muted">{c.profile.season === "warm" ? tr("Warm-season") : tr("Cool-season")}</span>}</p>
              <p className="mt-2 text-sm text-muted">{tr(c.profile.summary)}</p>
              <p className="mt-auto pt-3 text-xs font-semibold text-forest-700">{c.nurseryDays ? tr("Nursery {0} days · ", [c.nurseryDays]) : tr("Sown directly · ")}{tr("first harvest ~")}{Math.round(c.daysToHarvest / 7)}{" "}{tr("weeks")}</p>
              {have.has(c.key) && <span className="chip mt-2">{tr("On your farm")}</span>}
            </Link>
          </li>
        ))}
      </ul>

      <section className="mt-10" aria-labelledby="charts">
        <h2 id="charts" className="mb-3 font-display text-2xl font-semibold text-forest-900">{tr("Crop charts")}</h2>
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-paper text-left text-xs uppercase tracking-wide text-muted">
              <tr>
                <th className="px-4 py-2">{tr("Crop")}</th><th className="px-4 py-2">{tr("Family")}</th><th className="px-4 py-2 text-right">{tr("Nursery")}</th><th className="px-4 py-2 text-right">{tr("First harvest")}</th>
                <th className="px-4 py-2 text-right">{tr("Harvest for")}</th><th className="px-4 py-2 text-right">{tr("In-row")}</th><th className="px-4 py-2 text-right">{tr("Between rows")}</th><th className="px-4 py-2 text-right">{tr("Plants / 100 m²")}</th><th className="px-4 py-2 text-right">{tr("Germination")}</th><th className="px-4 py-2">{tr("Temperature")}</th>
              </tr>
            </thead>
            <tbody>
              {LIBRARY.map((c) => (
                <tr key={c.key} className="border-t border-line">
                  <td className="px-4 py-2 font-medium"><Link className="text-forest-700 underline" href={`${base}/${c.key}`}>{tr(c.name)}</Link></td>
                  <td className="px-4 py-2">{tr(c.family)}</td>
                  <td className="px-4 py-2 text-right">{c.nurseryDays ? `${c.nurseryDays} d` : tr("direct")}</td>
                  <td className="px-4 py-2 text-right">{c.daysToHarvest} d</td>
                  <td className="px-4 py-2 text-right">{c.harvestWeeks}{" "}{tr("wk")}</td>
                  <td className="px-4 py-2 text-right">{c.spacingCm}{" "}{tr("cm")}</td>
                  <td className="px-4 py-2 text-right">{c.rowSpacingCm}{" "}{tr("cm")}</td>
                  <td className="px-4 py-2 text-right">{Math.floor(100 / ((c.spacingCm / 100) * (c.rowSpacingCm / 100)))}</td>
                  <td className="px-4 py-2 text-right">{c.germinationPct}%</td>
                  <td className="px-4 py-2">{tr(c.profile.factors.temperature)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Hint className="mt-3">{tr("Typical open-field values, counted from sowing. They vary with variety, season and soil — once a crop is on your farm, change its numbers in the Workbook to match your experience.")}</Hint>
      </section>
    </div>
  );
}
