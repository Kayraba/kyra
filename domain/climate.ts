// Climate at the farm: day length, last year's temperatures by month, the frost window, and an
// ESTIMATE of how many days a crop needs when it is sown in a given month.
//
// The estimate is a simple, explainable model — not a forecast and not advice:
//   • a seed packet's "days to maturity" is taken as the time needed in good growing weather;
//   • each day counts for less when it is colder than the crop likes, or when days are short;
//   • the days are added up until they amount to the packet's number.
// Warm-season crops: no growth at a monthly mean of 10 °C or below, full speed from 21 °C.
// Cool-season crops: no growth at 4 °C or below, full speed from 16 °C.
// Day length: full speed from 12 hours of daylight, in proportion below that.
// It never changes a plan's dates; it is shown next to them.
import { addDays } from "./dates";

export type SeasonType = "warm" | "cool";

export interface DailyTemp {
  date: string;
  tMin: number | null;
  tMax: number | null;
  tMean: number | null;
}
export interface MonthClimate {
  month: number; // 1–12
  tMean: number | null;
  tMin: number | null; // average daily low
  tMax: number | null; // average daily high
  frostDays: number; // days with a low at or below 0 °C
}
export interface ClimateSummary {
  year: number;
  months: MonthClimate[];
  /** "MM-DD" of the last frost before the growing season and the first one after it; null = no frost. */
  lastFrost: string | null;
  firstFrost: string | null;
}

const rad = (d: number) => (d * Math.PI) / 180;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

function dayOfYear(iso: string): number {
  const d = new Date(`${iso}T00:00:00Z`);
  return Math.round((d.getTime() - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86_400_000) + 1;
}

/** Hours of daylight (sunrise to sunset) at a latitude on a date. 0 in polar night, 24 in polar day. */
export function dayLength(latitude: number, iso: string): number {
  const decl = rad(23.44) * Math.sin(rad((360 / 365) * (dayOfYear(iso) - 81)));
  const x = -Math.tan(rad(clamp(latitude, -89.9, 89.9))) * Math.tan(decl);
  if (x >= 1) return 0;
  if (x <= -1) return 24;
  return (24 / Math.PI) * Math.acos(x);
}

/** Summarises one year of daily temperatures. Months with no readings stay null. */
export function summariseYear(days: DailyTemp[], latitude: number): ClimateSummary {
  const year = days[0] ? Number(days[0].date.slice(0, 4)) : new Date().getUTCFullYear();
  const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null);
  const months: MonthClimate[] = Array.from({ length: 12 }, (_, i) => {
    const mine = days.filter((d) => Number(d.date.slice(5, 7)) === i + 1);
    const means = mine.map((d) => d.tMean ?? (d.tMin !== null && d.tMax !== null ? (d.tMin + d.tMax) / 2 : null)).filter((v): v is number => v !== null);
    return {
      month: i + 1,
      tMean: avg(means),
      tMin: avg(mine.map((d) => d.tMin).filter((v): v is number => v !== null)),
      tMax: avg(mine.map((d) => d.tMax).filter((v): v is number => v !== null)),
      frostDays: mine.filter((d) => d.tMin !== null && d.tMin <= 0).length,
    };
  });
  // The growing season is the half of the year around midsummer: Jan–Jun leads into it in the north,
  // Jul–Dec in the south.
  const north = latitude >= 0;
  const frosts = days.filter((d) => d.tMin !== null && d.tMin <= 0).map((d) => d.date.slice(5));
  const firstHalf = frosts.filter((d) => d < "07-01");
  const secondHalf = frosts.filter((d) => d >= "07-01");
  const spring = north ? firstHalf : secondHalf;
  const autumn = north ? secondHalf : firstHalf;
  return { year, months, lastFrost: spring.length ? spring[spring.length - 1]! : null, firstFrost: autumn.length ? autumn[0]! : null };
}

/** How much of a good growing day one day is worth (0–1), from the month's mean temperature and the day length. */
export function growthRate(tMean: number, hoursOfLight: number, type: SeasonType): number {
  const [base, full] = type === "warm" ? [10, 21] : [4, 16];
  return clamp((tMean - base) / (full - base), 0, 1) * clamp(hoursOfLight / 12, 0, 1);
}

export interface MaturityEstimate {
  /** Days from sowing to maturity at this farm, or null when the crop would not get there within the limit. */
  days: number | null;
  packetDays: number;
  /** True when a month the crop grows through has no temperature record. */
  incomplete: boolean;
}

/** Days to maturity for a sowing date, from the farm's own monthly temperatures and day length. */
export function adjustedDays(packetDays: number, sowOn: string, climate: ClimateSummary, latitude: number, type: SeasonType): MaturityEstimate {
  const limit = Math.min(540, Math.max(120, packetDays * 4));
  let units = 0;
  let incomplete = false;
  for (let d = 0; d < limit; d++) {
    const date = addDays(sowOn, d);
    const m = climate.months[Number(date.slice(5, 7)) - 1];
    if (!m || m.tMean === null) {
      incomplete = true;
      continue;
    }
    units += growthRate(m.tMean, dayLength(latitude, date), type);
    if (units >= packetDays) return { days: d + 1, packetDays, incomplete };
  }
  return { days: null, packetDays, incomplete };
}

/** The estimate for a sowing on the 15th of each month of a year. */
export function maturityByMonth(packetDays: number, year: number, climate: ClimateSummary, latitude: number, type: SeasonType): (MaturityEstimate & { month: number })[] {
  return Array.from({ length: 12 }, (_, i) => ({ month: i + 1, ...adjustedDays(packetDays, `${year}-${String(i + 1).padStart(2, "0")}-15`, climate, latitude, type) }));
}
