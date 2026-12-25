// Weather via Open-Meteo (https://open-meteo.com) — free, no key needed for non-commercial use.
// Forecasts are cached per farm for an hour; if the provider is unreachable, the last forecast is shown, marked as old.
import type { Queryable } from "./db-core";
import { assertCan } from "./farms";
import { todayIn } from "@/domain/dates";
import { cleanThresholds, parseOpenMeteo, weatherAlerts, type WeatherDay } from "@/domain/weather";

export const PROVIDER = "Open-Meteo";
const TTL_MS = 60 * 60_000;

export function forecastUrl(lat: number, lon: number, tz: string) {
  const p = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max",
    timezone: tz,
    forecast_days: "10",
    wind_speed_unit: "kmh",
  });
  // KYRA_WEATHER_URL lets tests (or a commercial Open-Meteo plan) use another endpoint with the same API.
  return `${process.env.KYRA_WEATHER_URL?.trim() || "https://api.open-meteo.com/v1/forecast"}?${p}`;
}

export type WeatherResult =
  | { status: "no_location" }
  | {
      status: "ok" | "stale";
      fetchedAt: string;
      days: WeatherDay[];
      alerts: ReturnType<typeof weatherAlerts>;
      thresholds: ReturnType<typeof cleanThresholds>;
      error?: string;
      latitude: number;
      longitude: number;
    }
  | { status: "unavailable"; error: string };

export async function getWeather(db: Queryable, userId: string, farmId: string, opts: { force?: boolean; fetchImpl?: typeof fetch; now?: Date; timeoutMs?: number } = {}): Promise<WeatherResult> {
  const { farm } = await assertCan(db, userId, farmId, "farm.view");
  if (farm.latitude === null || farm.longitude === null) return { status: "no_location" };
  const now = opts.now ?? new Date();
  const thresholds = cleanThresholds(farm.settings?.weather);
  const today = todayIn(farm.timezone, now);
  const cached = await db.query<{ fetched_at: string; payload: unknown; latitude: number; longitude: number }>(
    `SELECT fetched_at::text AS fetched_at, payload, latitude, longitude FROM weather_cache WHERE farm_id=$1`,
    [farmId],
  );
  const c = cached.rows[0];
  const sameSpot = c && Math.abs(c.latitude - farm.latitude) < 1e-6 && Math.abs(c.longitude - farm.longitude) < 1e-6;
  const fresh = c && sameSpot && now.getTime() - Date.parse(c.fetched_at) < TTL_MS;
  const build = (payload: unknown, fetchedAt: string, status: "ok" | "stale", error?: string): WeatherResult => {
    const days = parseOpenMeteo(payload);
    return { status, fetchedAt, days, alerts: weatherAlerts(days, thresholds, today), thresholds, error, latitude: farm.latitude!, longitude: farm.longitude! };
  };
  // Refreshing is limited to once per TTL per farm, even with force, to respect the free service.
  if (fresh && (!opts.force || now.getTime() - Date.parse(c.fetched_at) < 10 * 60_000)) return build(c.payload, c.fetched_at, "ok");

  try {
    const res = await (opts.fetchImpl ?? fetch)(forecastUrl(farm.latitude, farm.longitude, farm.timezone), {
      headers: { "User-Agent": "Kyra farm planner" },
      signal: AbortSignal.timeout(opts.timeoutMs ?? 12_000),
    });
    if (!res.ok) throw new Error(res.status === 429 ? "The weather service is busy (too many requests)." : `The weather service answered ${res.status}.`);
    const json = await res.json();
    parseOpenMeteo(json); // validate before caching
    const fetchedAt = now.toISOString();
    await db.query(
      `INSERT INTO weather_cache (farm_id, provider, latitude, longitude, fetched_at, payload) VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (farm_id) DO UPDATE SET provider=EXCLUDED.provider, latitude=EXCLUDED.latitude, longitude=EXCLUDED.longitude, fetched_at=EXCLUDED.fetched_at, payload=EXCLUDED.payload`,
      [farmId, PROVIDER, farm.latitude, farm.longitude, fetchedAt, JSON.stringify(json)],
    );
    return build(json, fetchedAt, "ok");
  } catch (e) {
    const msg = e instanceof Error && e.name !== "TimeoutError" && !/fetch failed/i.test(e.message) ? e.message : "Couldn't reach the weather service.";
    if (c && sameSpot) return build(c.payload, c.fetched_at, "stale", msg);
    return { status: "unavailable", error: msg };
  }
}

/** The last forecast Kyra already has for the farm (no request to the weather service), by date. */
export async function cachedForecast(db: Queryable, farmId: string): Promise<Map<string, WeatherDay>> {
  const c = await db.query<{ payload: unknown }>(`SELECT payload FROM weather_cache WHERE farm_id=$1`, [farmId]);
  try {
    return new Map(c.rows[0] ? parseOpenMeteo(c.rows[0].payload).map((d) => [d.date, d]) : []);
  } catch {
    return new Map();
  }
}
