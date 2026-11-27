import { describe, expect, it } from "vitest";
import { findBlocks, occupancy, planWarnings, type PlanBatch } from "./planning";

const b = (o: Partial<PlanBatch> & { id: string }): PlanBatch => ({ code: o.id, blockId: "A", cropLabel: "Tomato", family: "Solanaceae", plantedOn: null, endsOn: null, expectedHarvestOn: null, status: "growing", ...o });

describe("planning", () => {
  it("open-ended batches (trees) occupy the block indefinitely", () => {
    expect(occupancy(b({ id: "x", plantedOn: "2020-03-01" }))).toEqual({ start: "2020-03-01", end: null });
    expect(occupancy(b({ id: "x", plantedOn: "2026-03-01", status: "finished", expectedHarvestOn: "2026-06-01" }))).toEqual({ start: "2026-03-01", end: "2026-06-01" });
    expect(occupancy(b({ id: "x" }))).toBeNull();
  });
  it("warns about overlaps in the same block only", () => {
    const w = planWarnings([b({ id: "T1", plantedOn: "2026-03-01", endsOn: "2026-07-01" }), b({ id: "T2", plantedOn: "2026-06-01", endsOn: "2026-09-01" }), b({ id: "T3", blockId: "B", plantedOn: "2026-06-01" })], 0);
    expect(w).toHaveLength(1);
    expect(w[0]).toMatchObject({ kind: "overlap", a: "T1", b: "T2" });
  });
  it("applies the rotation rule only when switched on", () => {
    const list = [b({ id: "T1", plantedOn: "2025-03-01", endsOn: "2025-08-01" }), b({ id: "P1", family: "solanaceae", plantedOn: "2026-03-01", endsOn: "2026-07-01" })];
    expect(planWarnings(list, 0)).toEqual([]);
    expect(planWarnings(list, 3)[0]).toMatchObject({ kind: "rotation", a: "T1", b: "P1" });
    expect(planWarnings([list[0]!, { ...list[1]!, family: "Fabaceae" }], 3)).toEqual([]);
  });
  it("finds free blocks that fit the rotation, best first, with reasons", () => {
    const blocks = [{ id: "A", name: "A" }, { id: "B", name: "B" }, { id: "C", name: "C" }];
    const batches = [b({ id: "T1", blockId: "A", plantedOn: "2026-03-01", endsOn: "2026-08-01" }), b({ id: "T0", blockId: "B", plantedOn: "2025-04-01", endsOn: "2025-09-01" })];
    const r = findBlocks(blocks, batches, { start: "2026-05-01", end: "2026-09-01" }, "Solanaceae", 3);
    expect(r[0]).toMatchObject({ blockId: "C", free: true, rotationOk: true });
    expect(r.find((x) => x.blockId === "A")).toMatchObject({ free: false });
    expect(r.find((x) => x.blockId === "B")).toMatchObject({ free: true, rotationOk: false });
    expect(r.find((x) => x.blockId === "B")!.reasons[0]).toMatch(/T0/);
  });
});
