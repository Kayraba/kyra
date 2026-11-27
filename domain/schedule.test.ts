import { describe, expect, it } from "vitest";
import { feedSchedule, plannedRevenue, seasonSegments, sowingDate } from "./schedule";
import { LIBRARY } from "./library";

describe("sowing date", () => {
  it("uses the nursery date, or estimates it from planting minus nursery days", () => {
    expect(sowingDate({ sownOn: "2026-01-10", plantedOn: "2026-02-20" }, { nurseryDays: 35 })).toEqual({ date: "2026-01-10", estimated: false });
    expect(sowingDate({ sownOn: null, plantedOn: "2026-02-20" }, { nurseryDays: 35 })).toEqual({ date: "2026-01-16", estimated: true });
    expect(sowingDate({ sownOn: null, plantedOn: "2026-02-20" }, { nurseryDays: null })).toEqual({ date: "2026-02-20", estimated: false });
    expect(sowingDate({ sownOn: null, plantedOn: null }, { nurseryDays: 10 })).toBeNull();
  });
});

describe("feeding schedule", () => {
  it("dates each step from sowing and expands repeats", () => {
    const ev = feedSchedule([{ id: "a", day: -7, feed: "Compost" }, { id: "b", day: 35, repeatEveryDays: 14, repeatUntilDay: 63, feed: "Potash" }], "2026-03-01");
    expect(ev.map((e) => `${e.date} ${e.feed}`)).toEqual(["2026-02-22 Compost", "2026-04-05 Potash", "2026-04-19 Potash", "2026-05-03 Potash"]);
    expect(new Set(ev.map((e) => e.key)).size).toBe(4); // stable unique keys
  });
  it("stops at the batch's end date", () => {
    expect(feedSchedule([{ id: "b", day: 0, repeatEveryDays: 7, repeatUntilDay: 70, feed: "x" }], "2026-03-01", "2026-03-15")).toHaveLength(3);
  });
});

describe("season segments", () => {
  const tomato = LIBRARY.find((c) => c.key === "tomato")!;
  it("lays the crop's stages end to end from sowing to the end of the harvest window", () => {
    const r = seasonSegments({ sownOn: "2026-01-01", plantedOn: "2026-02-05", endsOn: null, expectedHarvestOn: null }, { nurseryDays: 35, daysToHarvest: 100, harvestWeeks: 8 }, tomato.stages);
    expect(r.sowing).toBe("2026-01-01");
    expect(r.harvestStart).toBe("2026-04-11");
    expect(r.end).toBe("2026-06-05"); // 8 weeks of harvest
    expect(r.segments[0]).toMatchObject({ label: tomato.stages[0]!.name, start: "2026-01-01", end: "2026-01-10" });
    expect(r.segments.at(-1)).toMatchObject({ kind: "harvest", start: "2026-04-11", end: "2026-06-05" });
    for (let i = 1; i < r.segments.length; i++) expect(r.segments[i]!.start > r.segments[i - 1]!.end).toBe(true); // no gaps/overlaps
  });
  it("without stages shows nursery, growing and harvest; 'Block free from' wins", () => {
    const r = seasonSegments({ sownOn: "2026-01-01", plantedOn: "2026-02-01", endsOn: "2026-05-31", expectedHarvestOn: null }, { nurseryDays: null, daysToHarvest: 100, harvestWeeks: 8 }, []);
    expect(r.segments.map((s) => s.kind)).toEqual(["nursery", "growing", "harvest"]);
    expect(r.segments.at(-1)!.end).toBe("2026-05-31");
  });
});

describe("planned revenue", () => {
  it("quantity × yield × price, exact in minor units; null when not planned", () => {
    expect(plannedRevenue(400, 1.25, 4550)).toEqual({ harvest: 500, revenueMinor: 2275000 });
    expect(plannedRevenue(400, 1.25, null)).toEqual({ harvest: 500, revenueMinor: null });
    expect(plannedRevenue(null, 1, 100)).toBeNull();
  });
});

describe("library", () => {
  it("has the requested crops with consistent, sorted stages and feeding steps", () => {
    expect(LIBRARY.map((c) => c.key).slice(0, 7)).toEqual(["cucumber", "habanero", "tomato", "african-eggplant", "aubergine", "okra", "lettuce"]);
    expect(LIBRARY.length).toBeGreaterThanOrEqual(23);
    for (const c of LIBRARY) {
      const days = c.stages.map((s) => s.startsDay);
      expect(days).toEqual([...days].sort((a, b) => a - b));
      expect(days[0]).toBe(0);
      expect(c.stages.at(-1)!.startsDay).toBeLessThanOrEqual(c.daysToHarvest + 7);
      expect(c.nurseryDays).toBeLessThan(c.daysToHarvest);
      for (const f of c.feeding) expect(f.how + f.feed).not.toMatch(/\d+\s*(kg|g|ml|l)\b/i); // no doses
      for (const p of c.profile.problems) expect(p.solution).not.toMatch(/\d+\s*(ml|g)\b/i);
    }
  });
});
