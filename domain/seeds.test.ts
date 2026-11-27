import { describe, expect, it } from "vitest";
import { allocateSeeds, lotState, type LotStock } from "./seeds";

const lot = (id: string, o: Partial<LotStock> = {}): LotStock => ({ id, unit: "seeds", balance: 1000, expiresOn: null, purchasedOn: null, ...o });

describe("lotState", () => {
  it("expired wins over everything; then empty; then expiring within 120 days", () => {
    expect(lotState({ expiresOn: "2026-01-01", balance: 500 }, "2026-06-01")).toBe("expired");
    expect(lotState({ expiresOn: "2026-01-01", balance: 0 }, "2026-06-01")).toBe("expired");
    expect(lotState({ expiresOn: null, balance: 0 }, "2026-06-01")).toBe("empty");
    expect(lotState({ expiresOn: "2026-09-29", balance: 5 }, "2026-06-01")).toBe("expiring");
    expect(lotState({ expiresOn: "2026-09-30", balance: 5 }, "2026-06-01")).toBe("ok");
    expect(lotState({ expiresOn: "2026-06-01", balance: 5 }, "2026-06-01")).toBe("expiring"); // good through its last day
    expect(lotState({ expiresOn: null, balance: 5 }, "2026-06-01")).toBe("ok");
  });
});

describe("allocateSeeds", () => {
  it("takes from the lot that expires first, then the next", () => {
    const r = allocateSeeds([lot("late", { expiresOn: "2028-01-01" }), lot("soon", { expiresOn: "2026-12-01", balance: 300 }), lot("never")], 500, "2026-06-01");
    expect(r).toEqual({ takes: [{ lotId: "soon", amount: 300 }, { lotId: "late", amount: 200 }], short: 0 });
  });
  it("skips expired, empty and weighed lots, and reports what is missing", () => {
    const r = allocateSeeds([lot("old", { expiresOn: "2026-01-01" }), lot("none", { balance: 0 }), lot("grams", { unit: "g" }), lot("ok", { balance: 120 })], 200, "2026-06-01");
    expect(r).toEqual({ takes: [{ lotId: "ok", amount: 120 }], short: 80 });
  });
  it("breaks ties by purchase date, rounds the need up and never takes part of a seed", () => {
    const r = allocateSeeds([lot("b", { purchasedOn: "2026-02-01", balance: 10.9 }), lot("a", { purchasedOn: "2026-01-01", balance: 3.5 })], 12.2, "2026-06-01");
    expect(r).toEqual({ takes: [{ lotId: "a", amount: 3 }, { lotId: "b", amount: 10 }], short: 0 });
  });
  it("does nothing for a zero or negative need", () => {
    expect(allocateSeeds([lot("a")], 0, "2026-06-01")).toEqual({ takes: [], short: 0 });
    expect(allocateSeeds([lot("a")], -5, "2026-06-01")).toEqual({ takes: [], short: 0 });
  });
});
