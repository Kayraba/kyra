import { describe, expect, it } from "vitest";
import { adjustedDays, dayLength, growthRate, maturityByMonth, summariseYear, type ClimateSummary, type DailyTemp } from "./climate";

function year(mean: (doy: number) => number, y = 2025): DailyTemp[] {
  const out: DailyTemp[] = [];
  for (let d = new Date(Date.UTC(y, 0, 1)); d.getUTCFullYear() === y; d = new Date(d.getTime() + 86_400_000)) {
    const doy = (d.getTime() - Date.UTC(y, 0, 1)) / 86_400_000;
    const m = mean(doy);
    out.push({ date: d.toISOString().slice(0, 10), tMin: m - 5, tMax: m + 5, tMean: m });
  }
  return out;
}
const temperate = (doy: number) => 10 - 10 * Math.cos(((doy - 15) / 365) * 2 * Math.PI); // 0 °C mid-January, 20 °C mid-July
const flat = (t: number): ClimateSummary => ({ year: 2025, months: Array.from({ length: 12 }, (_, i) => ({ month: i + 1, tMean: t, tMin: t - 5, tMax: t + 5, frostDays: 0 })), lastFrost: null, firstFrost: null });

describe("dayLength", () => {
  it("is 12 hours everywhere at the equinox and at the equator all year", () => {
    expect(dayLength(52, "2025-03-21")).toBeCloseTo(12, 0);
    expect(dayLength(0, "2025-06-21")).toBeCloseTo(12, 1);
    expect(dayLength(0, "2025-12-21")).toBeCloseTo(12, 1);
  });
  it("is long in summer and short in winter, mirrored in the south", () => {
    expect(dayLength(52, "2025-06-21")).toBeGreaterThan(16);
    expect(dayLength(52, "2025-12-21")).toBeLessThan(8);
    expect(dayLength(-52, "2025-12-21")).toBeCloseTo(dayLength(52, "2025-06-21"), 0);
  });
  it("handles polar day and night", () => {
    expect(dayLength(80, "2025-06-21")).toBe(24);
    expect(dayLength(80, "2025-12-21")).toBe(0);
  });
});

describe("summariseYear", () => {
  it("averages by month and finds the frost window in the north", () => {
    const s = summariseYear(year(temperate), 52);
    expect(s.year).toBe(2025);
    expect(s.months[0]!.tMean).toBeLessThan(1);
    expect(s.months[6]!.tMean).toBeGreaterThan(19);
    expect(s.months[0]!.frostDays).toBe(31);
    expect(s.months[6]!.frostDays).toBe(0);
    expect(s.lastFrost! > "03-15" && s.lastFrost! < "05-01").toBe(true);
    expect(s.firstFrost! > "10-01" && s.firstFrost! < "11-30").toBe(true);
  });
  it("swaps the halves in the south, and reports no frost where there is none", () => {
    const south = summariseYear(year((d) => temperate((d + 182) % 365)), -40);
    expect(south.lastFrost! > "07-01").toBe(true);
    expect(south.firstFrost! < "07-01").toBe(true);
    expect(summariseYear(year(() => 25), 5)).toMatchObject({ lastFrost: null, firstFrost: null });
  });
  it("leaves months without readings empty", () => {
    const s = summariseYear(year(temperate).filter((d) => d.date.slice(5, 7) !== "02"), 52);
    expect(s.months[1]).toMatchObject({ tMean: null, tMin: null, tMax: null, frostDays: 0 });
  });
});

describe("growthRate", () => {
  it("is zero at or below the base temperature and full from the upper one, with 12 hours of light", () => {
    expect(growthRate(10, 12, "warm")).toBe(0);
    expect(growthRate(21, 12, "warm")).toBe(1);
    expect(growthRate(30, 14, "warm")).toBe(1);
    expect(growthRate(4, 12, "cool")).toBe(0);
    expect(growthRate(10, 12, "cool")).toBeCloseTo(0.5);
  });
  it("is scaled down by short days", () => {
    expect(growthRate(21, 6, "warm")).toBeCloseTo(0.5);
  });
});

describe("adjustedDays", () => {
  it("equals the packet in ideal weather", () => {
    expect(adjustedDays(60, "2025-06-01", flat(26), 0, "warm")).toEqual({ days: 60, packetDays: 60, incomplete: false });
  });
  it("takes longer when it is cooler than the crop likes", () => {
    const d = adjustedDays(60, "2025-06-01", flat(15.5), 0, "warm").days!; // half speed
    expect(d).toBeGreaterThan(115);
    expect(d).toBeLessThan(125);
  });
  it("gives up when the crop would never get there", () => {
    expect(adjustedDays(60, "2025-06-01", flat(8), 0, "warm").days).toBeNull();
  });
  it("a cool-season crop is faster than a warm-season one in a temperate spring", () => {
    const c = summariseYear(year(temperate), 52);
    const cool = adjustedDays(60, "2025-04-15", c, 52, "cool").days!;
    const warm = adjustedDays(60, "2025-04-15", c, 52, "warm").days!;
    expect(cool).toBeLessThan(warm);
    expect(cool).toBeGreaterThanOrEqual(60);
  });
  it("marks an estimate that crossed a month with no record", () => {
    const c = flat(26);
    c.months[6]!.tMean = null;
    expect(adjustedDays(60, "2025-06-15", c, 0, "warm")).toMatchObject({ incomplete: true });
  });
  it("gives twelve estimates, slower away from summer", () => {
    const c = summariseYear(year(temperate), 52);
    const m = maturityByMonth(60, 2026, c, 52, "cool");
    expect(m).toHaveLength(12);
    expect(m[4]!.days!).toBeLessThan(m[8]!.days ?? Infinity);
  });
});
