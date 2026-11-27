import { getT } from "@/i18n/server";
import type { Metadata } from "next";
import Link from "next/link";
import { loadFarm } from "@/server/page";
import { getWeather, PROVIDER } from "@/server/weather";
import { can } from "@/domain/permissions";
import { weatherText } from "@/domain/weather";
import { Hint, PageHeader } from "@/components/ui";
import { WeatherAlerts } from "@/components/WeatherAlerts";
import { RefreshWeather } from "@/components/RefreshWeather";
import { getClimate, maturityTable } from "@/server/climate";
import { ClimateChart, FrostWindow, MaturityTable } from "@/components/ClimatePanel";
import { LoadClimate } from "@/components/LoadClimate";

export async function generateMetadata(): Promise<Metadata> {
  const tr = await getT();
  return { title: tr("Weather") };
}

const fmt = (v: number | null, unit: string) => (v === null ? "—" : `${Math.round(v * 10) / 10}${unit}`);

export default async function Weather({ params }: { params: Promise<{ farmId: string }> }) {
  const tr = await getT();
  const { farmId } = await params;
  const { user, db, role, farm } = await loadFarm(farmId);
  const w = await getWeather(db, user.id, farmId);
  const climate = await getClimate(db, user.id, farmId);
  const maturity = climate.status === "ok" ? await maturityTable(db, user.id, farmId, climate.summary, climate.latitude, climate.summary.year + 1) : null;
  return (
    <div className="max-w-6xl">
      <PageHeader title={tr("Weather")} guide="weather" description={tr("10-day forecast, with alerts at the limits you set.")} actions={w.status !== "no_location" ? <RefreshWeather farmId={farmId} /> : undefined} />
      {w.status === "no_location" ? (
        <div className="card p-6 text-sm">
          <p className="font-semibold">{tr("Set the farm's location first.")}</p>
          <p className="mt-1 text-muted">{tr("Kyra needs the latitude and longitude of the farm to get a forecast.")}</p>
          {can(role, "farm.edit") ? <Link className="btn btn-primary mt-4" href={`/farms/${farmId}/settings#options`}>{tr("Set location")}</Link> : <p className="mt-2 text-muted">{tr("Ask the farm owner to set it in Team & settings.")}</p>}
        </div>
      ) : w.status === "unavailable" ? (
        <div role="alert" className="card border-amber-200 p-6 text-sm">
          <p className="font-semibold">{tr("The forecast is not available right now.")}</p>
          <p className="mt-1 text-muted">{tr(w.error)}{" "}{tr("Try Refresh in a few minutes. Everything else in Kyra works normally.")}</p>
        </div>
      ) : (
        <>
          {w.status === "stale" && (
            <p role="status" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">{tr("Showing the last forecast from")}{" "}{new Date(w.fetchedAt).toLocaleString(tr.intl, { timeZone: farm.timezone })} — {tr(w.error)}
            </p>
          )}
          <section className="mb-6">
            <h2 className="mb-3 font-display text-xl font-semibold text-forest-900">{tr("Alerts")}</h2>
            <WeatherAlerts alerts={w.alerts} />
          </section>
          <div className="card overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">{tr("Daily forecast")}</caption>
              <thead className="bg-paper text-left text-xs uppercase tracking-wide text-muted">
                <tr><th className="px-4 py-2">{tr("Day")}</th><th className="px-4 py-2">{tr("Sky")}</th><th className="px-4 py-2 text-right">{tr("Low")}</th><th className="px-4 py-2 text-right">{tr("High")}</th><th className="px-4 py-2 text-right">{tr("Rain")}</th><th className="px-4 py-2 text-right">{tr("Chance")}</th><th className="px-4 py-2 text-right">{tr("Wind / gusts")}</th></tr>
              </thead>
              <tbody>
                {w.days.map((d) => (
                  <tr key={d.date} className="border-t border-line">
                    <td className="px-4 py-2 font-medium">{tr.date(d.date)}</td>
                    <td className="px-4 py-2">{weatherText(d.code)}</td>
                    <td className={`px-4 py-2 text-right ${d.tMin !== null && d.tMin <= w.thresholds.frostC ? "font-semibold text-sky-700" : ""}`}>{tr(fmt(d.tMin, "°C"))}</td>
                    <td className={`px-4 py-2 text-right ${d.tMax !== null && d.tMax >= w.thresholds.heatC ? "font-semibold text-red-700" : ""}`}>{tr(fmt(d.tMax, "°C"))}</td>
                    <td className="px-4 py-2 text-right">{tr(fmt(d.rainMm, " mm"))}</td>
                    <td className="px-4 py-2 text-right">{tr(fmt(d.rainChance, "%"))}</td>
                    <td className="px-4 py-2 text-right">{tr(fmt(d.windMax, ""))} / {tr(fmt(d.gustMax, " km/h"))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-4 space-y-2">
            <Hint>{tr("Forecast by")}{" "}<a className="underline" href="https://open-meteo.com" rel="noreferrer" target="_blank">{tr(PROVIDER)}</a>{" "}{tr("for")}{" "}{w.latitude.toFixed(4)}, {w.longitude.toFixed(4)}{" "}{tr("· updated")}{" "}{new Date(w.fetchedAt).toLocaleString(tr.intl, { timeZone: farm.timezone })}{tr(". Forecasts are estimates and can be wrong, especially more than 3 days ahead.")}</Hint>
            <Hint>{tr("Alert thresholds: frost ≤")}{" "}{w.thresholds.frostC}{tr("°C, heat ≥")}{" "}{w.thresholds.heatC}{tr("°C, rain ≥")}{" "}{w.thresholds.rainMm}{" "}{tr("mm, gusts ≥")}{" "}{w.thresholds.gustKmh}{" "}{tr("km/h.")}{" "}{can(role, "farm.edit") && <Link className="underline" href={`/farms/${farmId}/settings#options`}>{tr("Change")}</Link>}</Hint>
          </div>
        </>
      )}
      {climate.status !== "no_location" && (
        <section className="mt-10" aria-labelledby="climate-h">
          <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 id="climate-h" className="section-title">{tr("Climate at your farm")}</h2>
              <p className="text-sm text-muted">{climate.status === "ok" ? tr("Daily temperatures for {0}, and the day length at your latitude.", [climate.summary.year]) : tr("Last year's temperatures, the frost window and maturity estimates for your crops.")}</p>
            </div>
            {can(role, "records.edit") && <LoadClimate farmId={farmId} label={climate.status === "ok" ? tr("Update") : tr("Load last year's temperatures")} />}
          </div>
          {climate.status === "none" ? (
            <div className="card p-6 text-sm text-muted">{can(role, "records.edit") ? tr("Nothing loaded yet. Kyra asks the weather archive once for last year's daily temperatures at the farm's location, then keeps the summary.") : tr("Not loaded yet. The owner or a manager can load it here.")}</div>
          ) : (
            <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
              <div className="card p-5"><ClimateChart climate={climate.summary} latitude={climate.latitude} /></div>
              <div className="card p-5">
                <h3 className="mb-3 font-display text-lg font-semibold text-ink">{tr("Frost window,")}{" "}{climate.summary.year}</h3>
                <FrostWindow climate={climate.summary} />
                <p className="mt-3 text-xs text-muted">{tr("From the days with a low of 0 °C or below. One year is a guide, not a guarantee — frost dates move from year to year.")}</p>
              </div>
              <div className="card p-5 lg:col-span-2">
                <h3 className="font-display text-lg font-semibold text-ink">{tr("Days to maturity, by sowing month")}</h3>
                <p className="mb-3 mt-1 text-sm text-muted">{tr("An estimate for a sowing on the 15th of each month, next to the number of days on the packet.")}</p>
                {maturity && maturity.crops.length > 0 ? <MaturityTable crops={maturity.crops} /> : <p className="text-sm text-muted">{tr("No crops to estimate yet. Add a crop from the library with its days to harvest.")}</p>}
                <div className="mt-3 space-y-1">
                  <Hint>{tr("How it is worked out: the packet's days are taken as time needed in good growing weather. Each day counts for less when the month is colder than the crop likes (warm-season crops: nothing at a monthly average of 10 °C, full speed from 21 °C; cool-season: nothing at 4 °C, full speed from 16 °C) or the day is shorter than 12 hours. “—” means the crop would not get there. It is a rough guide and never changes your plan's dates.")}</Hint>
                  {maturity && maturity.skipped > 0 && <Hint>{maturity.skipped}{" "}{tr("crop")}{maturity.skipped === 1 ? tr(" is") : tr("s are")}{" "}{tr("left out: Kyra only knows whether a crop is warm- or cool-season for crops added from the library, and needs its days to harvest.")}</Hint>}
                  <Hint>{tr("Temperatures by")}{" "}<a className="underline" href="https://open-meteo.com" rel="noreferrer" target="_blank">{tr(climate.provider)}</a>{" "}{tr("historical archive · loaded")}{" "}{new Date(climate.fetchedAt).toLocaleDateString(tr.intl, { timeZone: farm.timezone })}.</Hint>
                </div>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
