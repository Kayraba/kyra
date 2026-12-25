import { describe, expect, it } from "vitest";
import { formatMoney, lineTotal, minorToDecimal, parseMoney } from "./money";

describe("money", () => {
  it("parses amounts written in different local styles into minor units", () => {
    expect(parseMoney("1234.50", "EUR")).toBe(123450);
    expect(parseMoney("1.234,50", "TRY")).toBe(123450);
    expect(parseMoney("1,234.50", "USD")).toBe(123450);
    expect(parseMoney("1 234,5", "EUR")).toBe(123450);
    expect(parseMoney("₺ 99", "TRY")).toBe(9900);
    expect(parseMoney("1.234", "EUR")).toBe(123400); // thousands group
    expect(parseMoney("1500", "JPY")).toBe(1500); // no minor units
  });
  it("rejects bad or over-precise amounts instead of rounding silently", () => {
    expect(parseMoney("abc", "EUR")).toBeNull();
    expect(parseMoney("-5", "EUR")).toBeNull();
    expect(parseMoney("0.125", "EUR")).toBeNull();
    expect(parseMoney("10.5", "JPY")).toBeNull();
  });
  it("computes line totals exactly, rounding half up once", () => {
    expect(lineTotal("12.5", 1999)).toBe(24988); // 249.875 → 249.88
    expect(lineTotal("3", 1001)).toBe(3003);
    expect(lineTotal("0.333", 300)).toBe(100); // 99.9 → 100
    expect(lineTotal("1000000", 123456789)).toBe(123456789000000);
    // classic float trap: 0.1 * 3 must be exactly 30 cents
    expect(lineTotal("0.1", 300)).toBe(30);
    expect(() => lineTotal("-1", 100)).toThrow();
  });
  it("formats and converts back", () => {
    expect(minorToDecimal(123450, "EUR")).toBe("1234.50");
    expect(minorToDecimal(5, "EUR")).toBe("0.05");
    expect(minorToDecimal(1500, "JPY")).toBe("1500");
    expect(formatMoney(123450, "EUR")).toBe("€1,234.50");
  });
});
