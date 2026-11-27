import { describe, expect, it } from "vitest";
import { convertArea, parseLatLonLines, polygonArea, validatePolygon, type PolygonGeometry } from "./geo";

// A ~100 m × 100 m square at latitude 41°: 100 m = 0.000898315° of latitude, and of longitude ÷ cos(41°).
const dLat = 100 / 111319.49;
const dLon = dLat / Math.cos((41 * Math.PI) / 180);
const square: PolygonGeometry = { type: "Polygon", coordinates: [[[29, 41], [29 + dLon, 41], [29 + dLon, 41 + dLat], [29, 41 + dLat], [29, 41]]] };

describe("geo", () => {
  it("measures a 100 m square as about one hectare", () => {
    const a = polygonArea(square);
    expect(a).toBeGreaterThan(9950);
    expect(a).toBeLessThan(10050);
    expect(convertArea(a, "ha")).toBeCloseTo(1, 1);
    expect(convertArea(10_000, "acre")).toBeCloseTo(2.4711, 3);
  });
  it("gives the same area for clockwise and anticlockwise drawing, open or closed", () => {
    const ring = square.coordinates[0]!.slice(0, 4);
    const cw = polygonArea({ type: "Polygon", coordinates: [[...ring].reverse()] });
    expect(cw).toBeCloseTo(polygonArea(square), 3);
  });
  it("subtracts holes", () => {
    const hole = [[29 + dLon / 4, 41 + dLat / 4], [29 + dLon / 2, 41 + dLat / 4], [29 + dLon / 2, 41 + dLat / 2], [29 + dLon / 4, 41 + dLat / 2]] as [number, number][];
    const withHole = polygonArea({ type: "Polygon", coordinates: [square.coordinates[0]!, hole] });
    expect(withHole / polygonArea(square)).toBeCloseTo(15 / 16, 2);
  });
  it("validates untrusted shapes", () => {
    expect(validatePolygon({ type: "Point", coordinates: [1, 2] })).toHaveProperty("error");
    expect(validatePolygon({ type: "Polygon", coordinates: [[[0, 0], [1, 1]]] })).toHaveProperty("error");
    expect(validatePolygon({ type: "Polygon", coordinates: [[[0, 0], [200, 0], [0, 1]]] })).toHaveProperty("error");
    const ok = validatePolygon({ type: "Polygon", coordinates: [square.coordinates[0]!.slice(0, 4)] });
    expect("geometry" in ok && ok.geometry.coordinates[0]!.length).toBe(5); // closed for storage
  });
  it("reads 'lat, lon' lines as copied from a phone", () => {
    expect(parseLatLonLines("40.98, 38.12\n40.99 38.13\n\n41;38.14")).toEqual({ points: [[38.12, 40.98], [38.13, 40.99], [38.14, 41]] });
    expect(parseLatLonLines("40.98\n")).toHaveProperty("error");
  });
});
