import { describe, expect, it } from "vitest";
import { expectedHarvest, stageOn } from "./crops";

const stages = [
  { name: "Establishment", startsDay: 0 },
  { name: "Flowering", startsDay: 40 },
  { name: "Fruit set", startsDay: 55 },
];

describe("expectedHarvest", () => {
  it("uses a batch override first", () => {
    expect(expectedHarvest({ plantedOn: "2026-04-01", expectedHarvestOn: "2026-08-01" }, { daysToHarvest: 70 })).toEqual({ date: "2026-08-01", source: "override" });
  });
  it("adds the crop's days to harvest to the planting date", () => {
    expect(expectedHarvest({ plantedOn: "2026-04-01", expectedHarvestOn: null }, { daysToHarvest: 70 })).toMatchObject({ date: "2026-06-10", source: "crop" });
  });
  it("says unknown rather than guessing", () => {
    expect(expectedHarvest({ plantedOn: "2026-04-01", expectedHarvestOn: null }, { daysToHarvest: null }).source).toBe("unknown");
    expect(expectedHarvest({ plantedOn: null, expectedHarvestOn: null }, { daysToHarvest: 70 }).source).toBe("unknown");
  });
});

describe("stageOn", () => {
  it("finds the current and next stage", () => {
    const s = stageOn(stages, "2026-04-01", "2026-05-15"); // day 44
    expect(s.day).toBe(44);
    expect(s.current?.name).toBe("Flowering");
    expect(s.next?.name).toBe("Fruit set");
    expect(s.daysUntilNext).toBe(11);
  });
  it("flags the day a stage starts", () => {
    expect(stageOn(stages, "2026-04-01", "2026-05-11").startedToday).toBe(true);
  });
  it("handles future plantings and no stages", () => {
    expect(stageOn(stages, "2026-06-01", "2026-05-30").current).toBeNull();
    expect(stageOn([], "2026-04-01", "2026-05-01").current).toBeNull();
  });
  it("two batches of the same crop are in different stages on the same day", () => {
    const a = stageOn(stages, "2026-03-01", "2026-05-01");
    const b = stageOn(stages, "2026-04-25", "2026-05-01");
    expect(a.current?.name).toBe("Fruit set");
    expect(b.current?.name).toBe("Establishment");
  });
});
