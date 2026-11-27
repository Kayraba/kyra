import { describe, expect, it } from "vitest";
import { batchArea, inProductUnit, nutrients, parseAnalysis, perHectare, plannedAmount, rateUnit, toKg, unitsFor } from "./fertiliser";

describe("fertiliser maths", () => {
  it("converts amounts to kilograms; volumes need a density", () => {
    expect(toKg(25, "kg", null)).toBe(25);
    expect(toKg(500, "g", null)).toBe(0.5);
    expect(toKg(1.2, "t", null)).toBe(1200);
    expect(toKg(10, "L", 1.3)).toBe(13);
    expect(toKg(250, "mL", 1.2)).toBeCloseTo(0.3, 6);
    expect(toKg(10, "L", null)).toBeNull(); // never guessed
  });
  it("works out nutrients from the label analysis", () => {
    expect(nutrients(50, { n: 15, p: 15, k: 15 })).toEqual({ n: 7.5, p: 7.5, k: 7.5 });
    expect(nutrients(25, { n: 12, p: 0, k: 46 })).toEqual({ n: 3, p: 0, k: 11.5 });
  });
  it("gives rates per hectare only when the area is known", () => {
    expect(perHectare(7.5, 1000)).toBe(75); // 7.5 kg on 0.1 ha
    expect(perHectare(7.5, null)).toBeNull();
    expect(perHectare(7.5, 0)).toBeNull();
  });
  it("reads analyses written in common ways and rejects impossible ones", () => {
    expect(parseAnalysis("15-15-15")).toEqual({ n: 15, p: 15, k: 15 });
    expect(parseAnalysis("12 0 46")).toEqual({ n: 12, p: 0, k: 46 });
    expect(parseAnalysis("20/10/10")).toEqual({ n: 20, p: 10, k: 10 });
    expect(parseAnalysis("0,5-0-0")).toEqual({ n: 0.5, p: 0, k: 0 });
    expect(parseAnalysis("60-60-60")).toBeNull();
    expect(parseAnalysis("NPK")).toBeNull();
  });
  it("offers weight units for weight products and volume units for liquids", () => {
    expect(unitsFor("kg")).toEqual(["kg", "g", "t"]);
    expect(unitsFor("L")).toEqual(["L", "mL"]);
    expect(rateUnit("kg", "plant")).toBe("g per plant");
    expect(rateUnit("L", "m2")).toBe("mL per m²");
    expect(rateUnit("L", "ha")).toBe("L per hectare");
    expect(inProductUnit(500, "g")).toBe(0.5);
    expect(inProductUnit(2, "t")).toBe(2000);
    expect(inProductUnit(250, "mL")).toBe(0.25);
  });
});

describe("area a batch covers", () => {
  it("uses plants and spacing when known, else the block's area", () => {
    expect(batchArea({ plants: 300, spacingCm: 50, rowSpacingCm: 100, blockAreaM2: 1200 })).toEqual({ m2: 150, source: "spacing" });
    expect(batchArea({ plants: 300, spacingCm: null, rowSpacingCm: 100, blockAreaM2: 1200 })).toEqual({ m2: 1200, source: "block" });
    expect(batchArea({ plants: null, spacingCm: 50, rowSpacingCm: 100, blockAreaM2: null })).toBeNull();
  });
});

describe("amount from the owner's own rate", () => {
  it("per plant: grams × plants, shown in kg from 1 kg up", () => {
    expect(plannedAmount(10, "plant", "kg", { plants: 300, areaM2: null })).toEqual({ amount: 3, unit: "kg", basis: "10 g per plant × 300 plants" });
    expect(plannedAmount(2.5, "plant", "kg", { plants: 120, areaM2: null })).toEqual({ amount: 300, unit: "g", basis: "2.5 g per plant × 120 plants" });
  });
  it("per m² and per hectare use the batch's area", () => {
    expect(plannedAmount(30, "m2", "kg", { plants: null, areaM2: 150 })).toEqual({ amount: 4.5, unit: "kg", basis: "30 g per m² × 150 m²" });
    expect(plannedAmount(200, "ha", "kg", { plants: null, areaM2: 1200 })).toEqual({ amount: 24, unit: "kg", basis: "200 kg per hectare × 0.12 ha" });
    expect(plannedAmount(5, "m2", "L", { plants: null, areaM2: 100 })).toEqual({ amount: 500, unit: "mL", basis: "5 mL per m² × 100 m²" });
    expect(plannedAmount(40, "ha", "L", { plants: null, areaM2: 5000 })).toEqual({ amount: 20, unit: "L", basis: "40 L per hectare × 0.5 ha" });
  });
  it("gives nothing rather than a guess when plants or area are missing", () => {
    expect(plannedAmount(10, "plant", "kg", { plants: null, areaM2: 500 })).toBeNull();
    expect(plannedAmount(30, "m2", "kg", { plants: 300, areaM2: null })).toBeNull();
    expect(plannedAmount(0, "ha", "kg", { plants: 300, areaM2: 500 })).toBeNull();
  });
});
