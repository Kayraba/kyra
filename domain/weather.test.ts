import { describe, expect, it } from "vitest";
import { cleanThresholds, parseOpenMeteo, weatherAlerts, DEFAULT_THRESHOLDS } from "./weather";

export const FIXTURE = {
  daily: {
    time: ["2026-11-12", "2026-11-13", "2026-11-14", "2026-11-15"],
    temperature_2m_min: [5, 1.5, 6, 8],
    temperature_2m_max: [14, 12, 36, 18],
    precipitation_sum: [0, 0, 2, 25.4],
    precipitation_probability_max: [0, 10, 30, 90],
    wind_speed_10m_max: [10, 12, 20, 40],
    wind_gusts_10m_max: [20, 25, 40, 72],
    weather_code: [0, 1, 2, 65],
  },
};

describe("weather", () => {
  it("parses the provider's daily forecast", () => {
    const d = parseOpenMeteo(FIXTURE);
    expect(d).toHaveLength(4);
    expect(d[3]).toMatchObject({ date: "2026-11-15", rainMm: 25.4, gustMax: 72, code: 65 });
    expect(() => parseOpenMeteo({ nope: 1 })).toThrow();
  });
  it("raises alerts from the farm's thresholds, skipping past days", () => {
    const a = weatherAlerts(parseOpenMeteo(FIXTURE), DEFAULT_THRESHOLDS, "2026-11-13");
    expect(a.map((x) => `${x.date}:${x.kind}`)).toEqual(["2026-11-13:frost", "2026-11-14:heat", "2026-11-15:rain", "2026-11-15:wind"]);
    expect(weatherAlerts(parseOpenMeteo(FIXTURE), { ...DEFAULT_THRESHOLDS, frostC: 0 }, "2026-11-13").some((x) => x.kind === "frost")).toBe(false);
  });
  it("rejects nonsense thresholds", () => {
    expect(cleanThresholds({ frostC: "abc", heatC: 999, rainMm: 10 })).toEqual({ ...DEFAULT_THRESHOLDS, rainMm: 10 });
  });
});
