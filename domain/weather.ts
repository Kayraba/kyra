// Weather: parsing the Open-Meteo daily forecast and turning it into explainable alerts.
// Thresholds are the farm's own settings; defaults are conservative and clearly labelled.

export interface WeatherDay {
  date: string;
  tMin: number | null;
  tMax: number | null;
  rainMm: number | null;
  rainChance: number | null;
  windMax: number | null; // km/h
  gustMax: number | null; // km/h
  code: number | null;
}

export interface Thresholds {
  frostC: number; // alert when min temperature at or below
  heatC: number; // alert when max temperature at or above
  rainMm: number; // alert when daily rain at or above
  gustKmh: number; // alert when gusts at or above
}
export const DEFAULT_THRESHOLDS: Thresholds = { frostC: 2, heatC: 35, rainMm: 20, gustKmh: 60 };

export function parseOpenMeteo(json: unknown): WeatherDay[] {
  const d = (json as { daily?: Record<string, unknown[]> })?.daily;
  if (!d || !Array.isArray(d.time)) throw new Error("Unexpected weather response");
  const num = (arr: unknown[] | undefined, i: number) => {
    const v = arr?.[i];
    return typeof v === "number" && Number.isFinite(v) ? v : null;
  };
  return (d.time as string[]).map((date, i) => ({
    date,
    tMin: num(d.temperature_2m_min, i),
    tMax: num(d.temperature_2m_max, i),
    rainMm: num(d.precipitation_sum, i),
    rainChance: num(d.precipitation_probability_max, i),
    windMax: num(d.wind_speed_10m_max, i),
    gustMax: num(d.wind_gusts_10m_max, i),
    code: num(d.weather_code, i),
  }));
}

export interface WeatherAlert {
  date: string;
  kind: "frost" | "heat" | "rain" | "wind";
  value: number;
  threshold: number;
  message: string;
}

export function weatherAlerts(days: WeatherDay[], t: Thresholds, today: string): WeatherAlert[] {
  const out: WeatherAlert[] = [];
  for (const d of days) {
    if (d.date < today) continue;
    if (d.tMin !== null && d.tMin <= t.frostC) out.push({ date: d.date, kind: "frost", value: d.tMin, threshold: t.frostC, message: `Low of ${d.tMin}°C (frost alert at ${t.frostC}°C or below)` });
    if (d.tMax !== null && d.tMax >= t.heatC) out.push({ date: d.date, kind: "heat", value: d.tMax, threshold: t.heatC, message: `High of ${d.tMax}°C (heat alert at ${t.heatC}°C or above)` });
    if (d.rainMm !== null && d.rainMm >= t.rainMm) out.push({ date: d.date, kind: "rain", value: d.rainMm, threshold: t.rainMm, message: `${d.rainMm} mm of rain expected (alert at ${t.rainMm} mm)` });
    if (d.gustMax !== null && d.gustMax >= t.gustKmh) out.push({ date: d.date, kind: "wind", value: d.gustMax, threshold: t.gustKmh, message: `Gusts up to ${d.gustMax} km/h (alert at ${t.gustKmh} km/h)` });
  }
  return out;
}

export function cleanThresholds(input: Partial<Record<keyof Thresholds, unknown>> | undefined): Thresholds {
  const n = (v: unknown, def: number, min: number, max: number) => {
    const x = Number(v);
    return Number.isFinite(x) && x >= min && x <= max ? x : def;
  };
  return {
    frostC: n(input?.frostC, DEFAULT_THRESHOLDS.frostC, -30, 15),
    heatC: n(input?.heatC, DEFAULT_THRESHOLDS.heatC, 15, 60),
    rainMm: n(input?.rainMm, DEFAULT_THRESHOLDS.rainMm, 1, 500),
    gustKmh: n(input?.gustKmh, DEFAULT_THRESHOLDS.gustKmh, 10, 250),
  };
}

const WMO: Record<number, string> = {
  0: "Clear", 1: "Mostly clear", 2: "Partly cloudy", 3: "Overcast", 45: "Fog", 48: "Freezing fog",
  51: "Light drizzle", 53: "Drizzle", 55: "Heavy drizzle", 56: "Freezing drizzle", 57: "Freezing drizzle",
  61: "Light rain", 63: "Rain", 65: "Heavy rain", 66: "Freezing rain", 67: "Freezing rain",
  71: "Light snow", 73: "Snow", 75: "Heavy snow", 77: "Snow grains", 80: "Showers", 81: "Showers", 82: "Violent showers",
  85: "Snow showers", 86: "Snow showers", 95: "Thunderstorm", 96: "Thunderstorm with hail", 99: "Thunderstorm with hail",
};
export const weatherText = (code: number | null) => (code === null ? "—" : (WMO[code] ?? `Code ${code}`));
