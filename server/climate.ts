// Climate record for a farm: last year's daily temperatures from Open-Meteo's historical archive
// (https://open-meteo.com — free for non-commercial use), summarised by month and kept for 90 days.
// Used only for the frost window and the maturity ESTIMATES shown next to a plan; never to change one.
import type { Queryable } from "./db-core";
import { assertCan } from "./farms";
import { invalid } from "./errors";
import { todayIn } from "@/domain/dates";
import { adjustedDays, maturityByMonth, summariseYear, type ClimateSummary, type DailyTemp, type MaturityEstimate, type SeasonType } from "@/domain/climate";
import { cropLabel } from "@/domain/crops";
import { libraryByKey, type CropProfile } from "@/domain/library";

const TTL_MS = 90 * 24 * 3600_000;

export function archiveUrl(lat: number, lon: number, tz: string, year: number) {
  const p = new URLSearchParams({ latitude: String(lat), longitude: String(lon), start_date: `${year}-01-01`, end_date: `${year}-12-31`, daily: "temperature_2m_max,temperature_2m_min,temperature_2m_mean", timezone: tz });
  // KYRA_CLIMATE_URL lets tests (or a commercial Open-Meteo plan) use another endpoint with the same API.
  return `${process.env.KYRA_CLIMATE_URL?.trim() || "https://archive-api.open-meteo.com/v1/archive"}?${p}`;
}

export function parseArchive(json: unknown): DailyTemp[] {
  const d = (json as { daily?: Record<string, unknown[]> })?.daily;
  if (!d || !Array.isArray(d.time) || d.time.length < 300) throw new Error("Unexpected climate response");
  const num = (arr: unknown[] | undefined, i: number) => (typeof arr?.[i] === "number" && Number.isFinite(arr[i] as number) ? (arr[i] as number) : null);
  return (d.time as string[]).map((date, i) => ({ date, tMin: num(d.temperature_2m_min, i), tMax: num(d.temperature_2m_max, i), tMean: num(d.temperature_2m_mean, i) }));
}

export type ClimateResult =
  | { status: "no_location" }
  | { status: "none"; error?: string; latitude: number }
  | { status: "ok"; summary: ClimateSummary; fetchedAt: string; latitude: number; provider: string };

/** The stored record, without asking the provider. */
export async function getClimate(db: Queryable, userId: string, farmId: string): Promise<ClimateResult> {
  const { farm } = await assertCan(db, userId, farmId, "farm.view");
  if (farm.latitude === null || farm.longitude === null) return { status: "no_location" };
  const c = await db.query<{ fetched_at: string; payload: ClimateSummary; latitude: number; longitude: number; provider: string }>(`SELECT fetched_at::text AS fetched_at, payload, latitude, longitude, provider FROM climate_cache WHERE farm_id=$1`, [farmId]);
  const row = c.rows[0];
  if (!row || Math.abs(row.latitude - farm.latitude) > 0.05 || Math.abs(row.longitude - farm.longitude) > 0.05) return { status: "none", latitude: farm.latitude };
  return { status: "ok", summary: row.payload, fetchedAt: row.fetched_at, latitude: farm.latitude, provider: row.provider };
}

/** Loads last year's temperatures when there is no record, it is over 90 days old, or the farm has moved. */
export async function refreshClimate(db: Queryable, userId: string, farmId: string, opts: { force?: boolean; fetchImpl?: typeof fetch; now?: Date } = {}): Promise<ClimateResult> {
  const { farm } = await assertCan(db, userId, farmId, opts.force ? "records.edit" : "farm.view");
  if (farm.latitude === null || farm.longitude === null) {
    if (opts.force) throw invalid("Set the farm's location first (Team & settings).");
    return { status: "no_location" };
  }
  const now = opts.now ?? new Date();
  const have = await getClimate(db, userId, farmId);
  // Asked for at most once a day per farm, even with force, to respect the free service.
  if (have.status === "ok" && now.getTime() - Date.parse(have.fetchedAt) < (opts.force ? 24 * 3600_000 : TTL_MS)) return have;
  const year = Number(todayIn(farm.timezone, now).slice(0, 4)) - 1;
  try {
    const res = await (opts.fetchImpl ?? fetch)(archiveUrl(farm.latitude, farm.longitude, farm.timezone, year), { headers: { "User-Agent": "Kyra farm planner" }, signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new Error(res.status === 429 ? "The climate service is busy (too many requests)." : `The climate service answered ${res.status}.`);
    const summary = summariseYear(parseArchive(await res.json()), farm.latitude);
    const fetchedAt = now.toISOString();
    await db.query(
      `INSERT INTO climate_cache (farm_id, provider, latitude, longitude, fetched_at, payload) VALUES ($1,'Open-Meteo',$2,$3,$4,$5)
       ON CONFLICT (farm_id) DO UPDATE SET provider=EXCLUDED.provider, latitude=EXCLUDED.latitude, longitude=EXCLUDED.longitude, fetched_at=EXCLUDED.fetched_at, payload=EXCLUDED.payload`,
      [farmId, farm.latitude, farm.longitude, fetchedAt, JSON.stringify(summary)],
    );
    return { status: "ok", summary, fetchedAt, latitude: farm.latitude, provider: "Open-Meteo" };
  } catch (e) {
    const msg = e instanceof Error && e.name !== "TimeoutError" && !/fetch failed/i.test(e.message) ? e.message : "Couldn't reach the climate service.";
    if (opts.force) throw invalid(msg);
    return have.status === "ok" ? have : { status: "none", error: msg, latitude: farm.latitude };
  }
}


export interface CropMaturity {
  id: string;
  label: string;
  packetDays: number;
  type: SeasonType;
  months: (MaturityEstimate & { month: number })[];
}

/** For each of the farm's crops with a known season type: days to maturity when sown mid-month, month by month. */
export async function maturityTable(db: Queryable, userId: string, farmId: string, climate: ClimateSummary, latitude: number, year: number): Promise<{ crops: CropMaturity[]; skipped: number }> {
  await assertCan(db, userId, farmId, "farm.view");
  const r = await db.query<{ id: string; name: string; variety: string; days_to_harvest: number | null; profile: CropProfile | null; library_key: string | null }>(
    `SELECT id, name, variety, days_to_harvest, profile, library_key FROM crops WHERE farm_id=$1 AND archived_at IS NULL ORDER BY lower(name), lower(variety)`,
    [farmId],
  );
  const crops: CropMaturity[] = [];
  let skipped = 0;
  for (const c of r.rows) {
    const type = c.profile?.season ?? (c.library_key ? libraryByKey(c.library_key)?.profile.season : undefined);
    if (!type || !c.days_to_harvest) {
      skipped++;
      continue;
    }
    crops.push({ id: c.id, label: cropLabel(c), packetDays: c.days_to_harvest, type, months: maturityByMonth(c.days_to_harvest, year, climate, latitude, type) });
  }
  return { crops, skipped };
}

/** The estimate for one batch, from the day it goes into the ground. null when it can't be estimated. */
export async function batchMaturity(db: Queryable, userId: string, farmId: string, input: { start: string | null; packetDays: number | null; type: SeasonType | null }): Promise<MaturityEstimate | null> {
  if (!input.start || !input.packetDays || !input.type) return null;
  const c = await getClimate(db, userId, farmId);
  if (c.status !== "ok") return null;
  return adjustedDays(input.packetDays, input.start, c.summary, c.latitude, input.type);
}
