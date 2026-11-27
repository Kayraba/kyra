import { describe, expect, it } from "vitest";
import { isPlaced, optimiseMap, scoreMap, type BedBlock, type BedPlanting } from "./beds";

const blocks: BedBlock[] = [
  { id: "A", name: "Block A", beds: 3 },
  { id: "B", name: "Block B", beds: 0 },
];
const p = (id: string, o: Partial<BedPlanting> = {}): BedPlanting => ({ id, code: id, cropLabel: id, family: null, demand: null, blockId: "A", bedFrom: 1, bedSpan: 1, start: "2026-03-01", end: "2026-05-31", ...o });

describe("isPlaced", () => {
  const m = new Map(blocks.map((b) => [b.id, b]));
  it("needs a block with beds, a date, and a run that fits", () => {
    expect(isPlaced(p("x"), m)).toBe(true);
    expect(isPlaced(p("x", { bedFrom: 3, bedSpan: 2 }), m)).toBe(false);
    expect(isPlaced(p("x", { blockId: "B" }), m)).toBe(false);
    expect(isPlaced(p("x", { bedFrom: null }), m)).toBe(false);
    expect(isPlaced(p("x", { start: null }), m)).toBe(false);
  });
});

describe("scoreMap", () => {
  it("has nothing to judge on an empty plan", () => {
    expect(scoreMap([], blocks, 0).overall).toBeNull();
  });
  it("counts placed plantings against all dated ones", () => {
    const s = scoreMap([p("a"), p("b", { bedFrom: null })], blocks, 0);
    expect(s.placement).toMatchObject({ placed: 1, total: 2, value: 0.5 });
  });
  it("flags two plantings in one bed at the same time, once per pair", () => {
    const s = scoreMap([p("a", { bedSpan: 2 }), p("b", { bedSpan: 2, start: "2026-05-01", end: "2026-07-01" })], blocks, 0);
    expect(s.issues.filter((i) => i.kind === "overlap")).toHaveLength(1);
    expect(s.overlap).toMatchObject({ clean: 0, placed: 2, value: 0 });
  });
  it("with no rotation gap, only a family straight after itself counts", () => {
    const a = p("a", { family: "Solanaceae" });
    const mid = p("m", { family: "Fabaceae", start: "2026-06-10", end: "2026-08-01" });
    const c = p("c", { family: "solanaceae ", start: "2026-08-10", end: "2026-10-01" });
    expect(scoreMap([a, mid, c], blocks, 0).rotation).toMatchObject({ ok: 2, checked: 2, value: 1 });
    const back = scoreMap([a, { ...c, start: "2026-06-10" }], blocks, 0);
    expect(back.rotation).toMatchObject({ ok: 0, checked: 1, value: 0 });
    expect(back.issues[0]).toMatchObject({ kind: "rotation", bed: 1, a: "a", b: "c" });
  });
  it("with a rotation gap, an earlier planting of the same family within it counts too", () => {
    const a = p("a", { family: "Solanaceae" });
    const mid = p("m", { family: "Fabaceae", start: "2026-06-10", end: "2026-08-01" });
    const c = p("c", { family: "Solanaceae", start: "2026-08-10", end: "2026-10-01" });
    expect(scoreMap([a, mid, c], blocks, 1).rotation).toMatchObject({ ok: 1, checked: 2 });
    const late = { ...c, start: "2027-08-10", end: "2027-10-01" };
    expect(scoreMap([a, mid, late], blocks, 1).rotation).toMatchObject({ ok: 1, checked: 1 }); // only "mid" has something inside its window
  });
  it("a heavy feeder straight after a heavy feeder lowers fertility; unknown demand is not judged", () => {
    const a = p("a", { demand: "heavy" });
    const b = p("b", { demand: "heavy", start: "2026-06-10", end: "2026-08-01" });
    expect(scoreMap([a, b], blocks, 0).fertility).toMatchObject({ ok: 0, checked: 1 });
    expect(scoreMap([a, { ...b, demand: "light" }], blocks, 0).fertility).toMatchObject({ ok: 1, checked: 1 });
    expect(scoreMap([a, { ...b, demand: null }], blocks, 0).fertility.value).toBeNull();
  });
  it("other beds don't affect each other", () => {
    const s = scoreMap([p("a", { family: "X" }), p("b", { family: "X", bedFrom: 2 })], blocks, 2);
    expect(s.issues).toEqual([]);
    expect(s.overall).toBe(1);
  });
});

describe("optimiseMap", () => {
  it("never moves a planting that already has beds, and never double-books", () => {
    const fixed = p("fixed");
    const r = optimiseMap([fixed, p("n1", { bedFrom: null }), p("n2", { bedFrom: null }), p("n3", { bedFrom: null })], blocks, 0);
    expect(r.placements.map((x) => x.bedFrom).sort()).toEqual([2, 3]);
    expect(r.placements.some((x) => x.id === "fixed")).toBe(false);
    expect(r.unplaced).toEqual([{ id: expect.stringMatching(/^n/), reason: "No run of free beds for its dates." }]);
    expect(r.after.overlap.value).toBe(1);
    expect(r.after.placement.placed).toBe(3);
  });
  it("keeps a planting in its own block and says why it can't be placed", () => {
    const r = optimiseMap([p("b", { blockId: "B", bedFrom: null }), p("w", { bedFrom: null, bedSpan: 4 })], blocks, 0);
    expect(r.placements).toEqual([]);
    expect(Object.fromEntries(r.unplaced.map((u) => [u.id, u.reason]))).toEqual({ b: "Its block is not divided into beds.", w: "Needs 4 beds side by side — more than its block has." });
  });
  it("gives a block to a planting without one", () => {
    const r = optimiseMap([p("free", { blockId: null, bedFrom: null })], blocks, 0);
    expect(r.placements).toEqual([{ id: "free", blockId: "A", bedFrom: 1 }]);
  });
  it("puts a crop after a different family when it has the choice", () => {
    const tom = p("tom", { family: "Solanaceae", bedFrom: 1 });
    const bean = p("bean", { family: "Fabaceae", bedFrom: 2 });
    const next = p("pepper", { family: "Solanaceae", bedFrom: null, start: "2026-06-10", end: "2026-09-01" });
    const one: BedBlock[] = [{ id: "A", name: "A", beds: 2 }];
    const r = optimiseMap([tom, bean, next], one, 0);
    expect(r.placements).toEqual([{ id: "pepper", blockId: "A", bedFrom: 2 }]);
    expect(r.after.rotation.value).toBe(1);
  });
  it("gives the same answer every time, and says when there is nothing to do", () => {
    const set = [p("a"), ...Array.from({ length: 6 }, (_, i) => p(`n${i}`, { bedFrom: null, start: `2026-0${(i % 3) + 3}-01`, end: `2026-0${(i % 3) + 4}-15`, family: i % 2 ? "X" : "Y" }))];
    expect(optimiseMap(set, blocks, 1)).toEqual(optimiseMap(set, blocks, 1));
    expect(optimiseMap([p("a")], blocks, 0)).toMatchObject({ placements: [], unplaced: [], scenarios: 0 });
    expect(optimiseMap([p("n", { bedFrom: null })], [{ id: "B", name: "B", beds: 0 }], 0).unplaced[0]!.reason).toBe("No block has beds yet.");
  });
});
