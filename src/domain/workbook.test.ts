import { describe, expect, it } from "vitest";
import { resolveRef, validateRow } from "./workbook";
import { parseClipboard } from "./paste";
import { can } from "./permissions";

const refs = {
  crops: [
    { id: "c1", label: "Tomato — Roma" },
    { id: "c2", label: "Tomato — Cherry" },
    { id: "c3", label: "Hazelnut" },
  ],
  blocks: [{ id: "b1", label: "North field" }],
};

describe("parseClipboard", () => {
  it("parses Excel TSV including quoted multi-line cells", () => {
    const text = 'A1\tB1\r\n"line1\nline2"\t"say ""hi"""\r\n';
    expect(parseClipboard(text)).toEqual([["A1", "B1"], ["line1\nline2", 'say "hi"']]);
  });
  it("keeps empty cells", () => {
    expect(parseClipboard("a\t\tc\n")).toEqual([["a", "", "c"]]);
  });
});

describe("resolveRef", () => {
  it("matches labels in different spellings", () => {
    expect(resolveRef("tomato - roma", refs.crops)).toEqual({ id: "c1" });
    expect(resolveRef("Tomato (Cherry)", refs.crops)).toEqual({ id: "c2" });
    expect(resolveRef("hazelnut", refs.crops)).toEqual({ id: "c3" });
  });
  it("refuses ambiguous or unknown names instead of guessing", () => {
    expect(resolveRef("Tomato", refs.crops)).toHaveProperty("error");
    expect(resolveRef("Olive", refs.crops)).toHaveProperty("error");
  });
});

describe("validateRow", () => {
  it("validates and converts a planting batch row", () => {
    const r = validateRow("plantings", { batch_code: "T1", crop: "Tomato — Roma", block: "north field", planted_on: "01/04/2026", spacing_cm: "45,5", status: "Growing" }, refs);
    expect(r.errors).toEqual({});
    expect(r.data).toMatchObject({ crop: "c1", block: "b1", planted_on: "2026-04-01", spacing_cm: 45.5, status: "growing" });
  });
  it("reports cell-level errors", () => {
    const r = validateRow("crops", { name: "", days_to_harvest: "6.5", spacing_cm: "-3" }, refs);
    expect(r.errors).toMatchObject({ name: "Required", days_to_harvest: "Whole number", spacing_cm: "Cannot be negative" });
  });
});

describe("permissions", () => {
  it("follows the role matrix", () => {
    expect(can("owner", "members.manage")).toBe(true);
    expect(can("manager", "members.manage")).toBe(false);
    expect(can("manager", "records.edit")).toBe(true);
    expect(can("worker", "records.edit")).toBe(false);
    expect(can("worker", "harvests.record")).toBe(true);
    expect(can("viewer", "tasks.complete")).toBe(false);
    expect(can(null, "farm.view")).toBe(false);
  });
});
