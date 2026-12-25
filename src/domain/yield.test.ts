import { describe, expect, it } from "vitest";
import { estimateYield } from "./yield";

const past = [
  { id: "1", code: "H-2022", quantity: 100, quantityUnit: "trees", harvested: 300 },
  { id: "2", code: "H-2023", quantity: 100, quantityUnit: "trees", harvested: 400 },
  { id: "3", code: "H-2024", quantity: 200, quantityUnit: "trees", harvested: 700 },
];

describe("yield estimate", () => {
  it("refuses to guess with fewer than 3 finished batches", () => {
    const r = estimateYield(past.slice(0, 2), "kg", { quantity: 150, quantityUnit: "trees" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/Not enough data: 2 finished batches/);
  });
  it("ignores batches planted in a different unit", () => {
    const r = estimateYield([...past.slice(0, 2), { ...past[2]!, quantityUnit: "rows" }], "kg", { quantity: 1, quantityUnit: "trees" });
    expect(r.ok).toBe(false);
  });
  it("uses the median per plant, with the observed range and the source batches", () => {
    const r = estimateYield(past, "kg", { quantity: 150, quantityUnit: "trees" });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.perPlant).toEqual({ median: 3.5, low: 3, high: 4 });
      expect(r.projected).toEqual({ median: 525, low: 450, high: 600 });
      expect(r.used.map((u) => u.code)).toEqual(["H-2022", "H-2023", "H-2024"]);
      expect(r.backtestError).toBeNull(); // needs 4+
    }
  });
  it("reports leave-one-out error when there is enough history", () => {
    const r = estimateYield([...past, { id: "4", code: "H-2025", quantity: 100, quantityUnit: "trees", harvested: 350 }], "kg");
    expect(r.ok && r.backtestError).toBeGreaterThan(0);
  });
});
