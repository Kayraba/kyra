import { describe, expect, it } from "vitest";
import { addDays, daysBetween, isIsoDate, normalizeDateInput, todayIn } from "./dates";

describe("dates", () => {
  it("adds calendar days across month/year/leap boundaries", () => {
    expect(addDays("2026-01-30", 2)).toBe("2026-02-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
  it("is not affected by daylight saving changes", () => {
    expect(daysBetween("2026-03-28", "2026-03-30")).toBe(2); // EU DST starts 29 Mar
    expect(daysBetween("2026-10-24", "2026-10-26")).toBe(2);
  });
  it("computes today in the farm's time zone, not the server's", () => {
    const instant = new Date("2026-06-30T22:30:00Z");
    expect(todayIn("Europe/Istanbul", instant)).toBe("2026-07-01");
    expect(todayIn("America/New_York", instant)).toBe("2026-06-30");
  });
  it("normalises spreadsheet dates", () => {
    expect(normalizeDateInput("2026-04-05")).toBe("2026-04-05");
    expect(normalizeDateInput("5/4/2026")).toBe("2026-04-05"); // day-first
    expect(normalizeDateInput("05.04.2026")).toBe("2026-04-05");
    expect(normalizeDateInput(46117)).toBe("2026-04-05"); // Excel serial
    expect(normalizeDateInput("31/02/2026")).toBeNull();
    expect(normalizeDateInput("tomorrow")).toBeNull();
    expect(isIsoDate("2026-02-30")).toBe(false);
  });
});
