import { describe, expect, it } from "vitest";
import { countByWeek, occupancyByMonth, plantsForArea, seedsNeeded, spreadByMonth, succession, weekStart } from "./season";

describe("succession", () => {
  it("plans plantings every N days with nursery, transplant and harvest dates", () => {
    const r = succession({ firstSowing: "2026-02-01", count: 3, everyDays: 14, nurseryDays: 35, daysToHarvest: 100, harvestWeeks: 8 });
    expect(r.map((x) => [x.sownOn, x.plantedOn, x.harvestStart])).toEqual([
      ["2026-02-01", "2026-03-08", "2026-05-12"],
      ["2026-02-15", "2026-03-22", "2026-05-26"],
      ["2026-03-01", "2026-04-05", "2026-06-09"],
    ]);
    expect(r[0]!.harvestEnd).toBe("2026-07-06");
  });
  it("direct-sown crops have no nursery date; count is capped", () => {
    expect(succession({ firstSowing: "2026-05-01", count: 1, everyDays: 7, nurseryDays: 0, daysToHarvest: 55, harvestWeeks: 8 })[0]).toMatchObject({ sownOn: null, plantedOn: "2026-05-01" });
    expect(succession({ firstSowing: "2026-05-01", count: 500, everyDays: 7, nurseryDays: 0, daysToHarvest: null, harvestWeeks: null })).toHaveLength(52);
  });
});

describe("plants and seeds", () => {
  it("counts plants from area and spacing", () => {
    expect(plantsForArea(100, 50, 100)).toBe(200); // 0.5 m × 1 m = 0.5 m² per plant
    expect(plantsForArea(10_000, 40, 75)).toBe(33333);
    expect(plantsForArea(0, 50, 100)).toBe(0);
  });
  it("adds germination losses and a safety margin, rounding up", () => {
    expect(seedsNeeded(200, 80, 15)).toBe(288);
    expect(seedsNeeded(200, 100, 0)).toBe(200);
    expect(seedsNeeded(0, 80)).toBe(0);
  });
});

describe("dashboard maths", () => {
  it("spreads planned revenue over the harvest window by month", () => {
    const m = spreadByMonth(6000, "2026-01-01", "2026-03-01"); // 31 + 28 + 1 days = 60
    expect(Math.round(m["2026-01"]!)).toBe(3100);
    expect(Math.round(m["2026-02"]!)).toBe(2800);
    expect(Math.round(m["2026-03"]!)).toBe(100);
  });
  it("measures block occupancy per month, counting overlaps once", () => {
    const o = occupancyByMonth(["A", "B"], [{ blockId: "A", start: "2026-01-01", end: "2026-01-31" }, { blockId: "A", start: "2026-01-10", end: "2026-02-14" }, { blockId: "B", start: "2026-02-15", end: null }], 2026);
    expect(o["2026-01"]).toBe(0.5); // A full, B empty
    expect(o["2026-02"]).toBeCloseTo((14 + 14) / 56, 5);
    expect(o["2026-12"]).toBe(0.5); // B open-ended
  });
  it("groups dates into Monday-based weeks", () => {
    expect(weekStart("2026-11-15")).toBe("2026-11-09"); // Sunday → previous Monday
    expect(countByWeek(["2026-11-09", "2026-11-15", "2026-11-16", "2027-06-01"], "2026-11-12", 4).map((w) => w.count)).toEqual([2, 1, 0, 0]);
  });
});
