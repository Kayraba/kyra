// Integration tests for sales & costs, planning, map, weather, offline sync, reports, yield and photo checks.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { openEmbedded, openPostgres, type Database } from "@/server/db-core";
import { createUser } from "@/server/auth-core";
import { acceptInvite, createFarm, createInvite, updateFarm, updateFarmOptions } from "@/server/farms";
import { loadWorkbook, saveWorkbook } from "@/server/workbook";
import { cancelSale, createCustomer, createExpense, createSale, financeSummary, getSale, listSales, recordPayment } from "@/server/finance";
import { exportGeoJson, importGeoJson, mapData, planningData, saveBoundary, suggestBlocks, yieldEstimateForBatch } from "@/server/planning";
import { getWeather } from "@/server/weather";
import { applyMutations, fieldSnapshot } from "@/server/field";
import { createTasks, harvestReport, listLogs, listTasks, recordHarvest } from "@/server/operations";
import { farmReport, toCsv } from "@/server/reports";
import { checkPhoto } from "@/server/photo";
import { FIXTURE } from "@/domain/weather.test";

let db: Database;
let owner: string, worker: string, viewer: string, stranger: string;
let farm: string, otherFarm: string;
const ids: Record<string, string> = {};

beforeAll(async () => {
  db = process.env.TEST_DATABASE_URL ? await openPostgres(process.env.TEST_DATABASE_URL) : await openEmbedded();
  const u = async (e: string) => (await createUser(db, { name: e.split("@")[0]!, email: e, password: "a long password 1" })).id;
  owner = await u("own11@example.com");
  worker = await u("wrk11@example.com");
  viewer = await u("vie11@example.com");
  stranger = await u("str11@example.com");
  farm = (await createFarm(db, owner, { name: "V11 farm", timezone: "Europe/Istanbul", currency: "TRY" })).id;
  otherFarm = (await createFarm(db, stranger, { name: "Other", currency: "EUR" })).id;
  await acceptInvite(db, worker, (await createInvite(db, owner, farm, "worker")).token);
  await acceptInvite(db, viewer, (await createInvite(db, owner, farm, "viewer")).token);
  const r = await saveWorkbook(db, owner, farm, {
    blocks: [
      { key: "a", values: { name: "Block A", area: "2", area_unit: "ha" } },
      { key: "b", values: { name: "Block B", area: "5000", area_unit: "m2" } },
      { key: "c", values: { name: "Block C" } },
    ],
    crops: [
      { key: "h", values: { name: "Hazelnut", variety: "Tombul", family: "Betulaceae" } },
      { key: "t", values: { name: "Tomato", family: "Solanaceae", days_to_harvest: "80" } },
      { key: "p", values: { name: "Pepper", family: "Solanaceae" } },
    ],
    plantings: [
      { key: "1", values: { batch_code: "HZ-20", crop: "Hazelnut", block: "Block A", planted_on: "2020-03-01", quantity: "100", quantity_unit: "trees", status: "finished", ends_on: "2021-01-01" } },
      { key: "2", values: { batch_code: "HZ-21", crop: "Hazelnut", block: "Block A", planted_on: "2021-03-01", quantity: "100", quantity_unit: "trees", status: "finished", ends_on: "2022-01-01" } },
      { key: "3", values: { batch_code: "HZ-22", crop: "Hazelnut", block: "Block A", planted_on: "2022-03-01", quantity: "200", quantity_unit: "trees", status: "finished", ends_on: "2023-01-01" } },
      { key: "4", values: { batch_code: "HZ-26", crop: "Hazelnut", block: "Block A", planted_on: "2026-03-01", quantity: "150", quantity_unit: "trees", status: "growing" } },
      { key: "5", values: { batch_code: "TOM-25", crop: "Tomato", block: "Block B", planted_on: "2025-04-01", ends_on: "2025-08-30", status: "finished" } },
      { key: "6", values: { batch_code: "PEP-26", crop: "Pepper", block: "Block B", planted_on: "2026-04-01", ends_on: "2026-09-01", status: "growing" } },
    ],
  });
  expect(r.ok).toBe(true);
  const wb = await loadWorkbook(db, owner, farm);
  for (const p of wb.plantings) ids[p.values.batch_code!] = p.id!;
  for (const b of wb.blocks) ids[b.values.name!] = b.id!;
  for (const c of wb.refs.crops) ids[c.label] = c.id;
  for (const [code, kg] of [["HZ-20", 300], ["HZ-21", 400], ["HZ-22", 700]] as const) await recordHarvest(db, owner, farm, { plantingId: ids[code]!, harvestedOn: "2022-09-01", quantity: kg, unit: "kg" });
});
afterAll(async () => db.close());

describe("sales and costs", () => {
  it("records a sale with exact line totals and numbers sales per farm", async () => {
    const cust = await createCustomer(db, owner, farm, { name: "Karadeniz Market", contact: "0555 000 0000" });
    const s = await createSale(db, owner, farm, {
      soldOn: "2026-09-10",
      customerId: cust,
      paid: "1.000,00",
      lines: [
        { description: "", plantingId: ids["HZ-22"], quantity: "12,5", unit: "kg", unitPrice: "199,99" }, // 2499.875 → 2499.88
        { description: "Delivery", quantity: "1", unit: "trip", unitPrice: "150" },
      ],
      idempotencyKey: "sale-key-1",
    });
    expect(s).toMatchObject({ number: 1, created: true });
    const detail = await getSale(db, owner, farm, s.id);
    expect(detail.sale.total_minor).toBe(264988);
    expect(detail.sale.paid_minor).toBe(100000);
    expect(detail.lines[0]).toMatchObject({ description: "Hazelnut — Tombul (HZ-22)", line_total_minor: 249988, batch_code: "HZ-22" });
    // Same key again (double click / retry) → same sale, nothing new.
    const again = await createSale(db, owner, farm, { soldOn: "2026-09-10", lines: [{ description: "x", quantity: "1", unit: "kg", unitPrice: "1" }], idempotencyKey: "sale-key-1" });
    expect(again).toMatchObject({ id: s.id, created: false });
    expect((await createSale(db, owner, farm, { soldOn: "2026-09-11", lines: [{ description: "Tomatoes", cropId: ids["Tomato"], quantity: "10", unit: "kg", unitPrice: "40" }] })).number).toBe(2);
  });

  it("payments can't exceed what is owed", async () => {
    const [sale] = (await listSales(db, owner, farm)).filter((s) => s.number === 1);
    await expect(recordPayment(db, owner, farm, sale!.id, "5000")).rejects.toThrow(/more than what is still owed/);
    await recordPayment(db, owner, farm, sale!.id, "1649,88");
    expect((await getSale(db, owner, farm, sale!.id)).sale.paid_minor).toBe(264988);
  });

  it("rejects invalid amounts and cross-farm references", async () => {
    await expect(createSale(db, owner, farm, { soldOn: "2026-09-10", lines: [{ description: "x", quantity: "1", unit: "kg", unitPrice: "0,125" }] })).rejects.toThrow(/not a valid amount/);
    await expect(createSale(db, owner, farm, { soldOn: "2026-09-10", lines: [{ description: "x", quantity: "0", unit: "kg", unitPrice: "1" }] })).rejects.toThrow(/more than 0/);
    const foreign = (await saveWorkbook(db, stranger, otherFarm, { crops: [{ key: "x", values: { name: "Foreign" } }] }), (await loadWorkbook(db, stranger, otherFarm)).refs.crops[0]!.id);
    await expect(createSale(db, owner, farm, { soldOn: "2026-09-10", lines: [{ description: "", cropId: foreign, quantity: "1", unit: "kg", unitPrice: "1" }] })).rejects.toThrow(/not on this farm/);
    await expect(createExpense(db, owner, farm, { spentOn: "2026-05-01", category: "Fuel", description: "Diesel", amount: "100", cropId: foreign })).rejects.toThrow(/not on this farm/);
  });

  it("allocates expenses to crops (directly or via a batch) and keeps unallocated costs separate", async () => {
    await createExpense(db, owner, farm, { spentOn: "2026-05-01", category: "Fertiliser", description: "NPK", amount: "500", plantingId: ids["HZ-26"], idempotencyKey: "e1" });
    await createExpense(db, owner, farm, { spentOn: "2026-05-01", category: "Fertiliser", description: "NPK", amount: "500", plantingId: ids["HZ-26"], idempotencyKey: "e1" }); // duplicate
    await createExpense(db, owner, farm, { spentOn: "2026-06-01", category: "Fuel", description: "Diesel", amount: "250,50" });
    const s = await financeSummary(db, owner, farm, "2026-01-01", "2026-12-31");
    expect(s).toMatchObject({ currency: "TRY", revenue: 264988 + 40000, collected: 264988, outstanding: 40000, expenses: 50000 + 25050 });
    const hz = s.byCrop.find((c) => c.label === "Hazelnut — Tombul")!;
    expect(hz).toMatchObject({ revenue: 249988, costs: 50000, margin: 199988 });
    expect(s.byCrop.find((c) => c.cropId === null)).toMatchObject({ revenue: 15000, costs: 25050 });
  });

  it("cancelled sales drop out of revenue", async () => {
    const s2 = (await listSales(db, owner, farm)).find((s) => s.number === 2)!;
    await cancelSale(db, owner, farm, s2.id);
    expect((await financeSummary(db, owner, farm)).revenue).toBe(264988);
  });

  it("workers can't see or record money; viewers can see but not record; outsiders get nothing", async () => {
    await expect(listSales(db, worker, farm)).rejects.toThrow(/permission/);
    await expect(createExpense(db, worker, farm, { spentOn: "2026-05-01", category: "Fuel", description: "x", amount: "1" })).rejects.toThrow(/permission/);
    expect((await listSales(db, viewer, farm)).length).toBe(2);
    await expect(createCustomer(db, viewer, farm, { name: "X" })).rejects.toThrow(/permission/);
    await expect(financeSummary(db, stranger, farm)).rejects.toThrow(/not a member/);
    expect((await farmReport(db, worker, farm, null, null)).money).toBeNull();
    expect((await farmReport(db, viewer, farm, null, null)).money).not.toBeNull();
  });
});

describe("planning", () => {
  it("flags rotation only when the farm switches it on", async () => {
    expect((await planningData(db, owner, farm)).warnings.filter((w) => w.kind === "rotation")).toEqual([]);
    await updateFarmOptions(db, owner, farm, { rotationYears: "3" });
    const w = (await planningData(db, owner, farm)).warnings;
    expect(w.filter((x) => x.kind === "rotation").map((x) => x.message).join("\n")).toMatch(/PEP-26 \(Solanaceae\) follows TOM-25/);
  });
  it("suggests free blocks with reasons", async () => {
    const r = await suggestBlocks(db, owner, farm, { start: "2026-05-01", end: "2026-08-01", family: "Solanaceae" });
    expect(r[0]).toMatchObject({ name: "Block C", free: true, rotationOk: true });
    expect(r.find((x) => x.name === "Block A")).toMatchObject({ free: false }); // HZ-26 trees, open-ended
    expect(r.find((x) => x.name === "Block B")!.reasons.join(" ")).toMatch(/PEP-26/);
  });
});

describe("map", () => {
  const dLat = 100 / 111319.49;
  const dLon = dLat / Math.cos((41 * Math.PI) / 180);
  const square = { type: "Polygon", coordinates: [[[38, 41], [38 + dLon, 41], [38 + dLon, 41 + dLat], [38, 41 + dLat]]] };

  it("saves a boundary, measures it and can set the block area from it", async () => {
    const r = await saveBoundary(db, owner, farm, ids["Block C"]!, square, true);
    expect(r.measuredM2).toBeGreaterThan(9950);
    const blk = (await mapData(db, owner, farm)).blocks.find((b) => b.name === "Block C")!;
    expect(blk.boundary?.coordinates[0]).toHaveLength(5);
    expect(blk.area).toBeGreaterThan(9950); // block unit is m2
    // The workbook sees the new area and revision (no lost update).
    const wb = await loadWorkbook(db, owner, farm);
    expect(Number(wb.blocks.find((b) => b.values.name === "Block C")!.values.area)).toBeGreaterThan(9950);
  });
  it("rejects bad shapes, other farms and workers", async () => {
    await expect(saveBoundary(db, owner, farm, ids["Block C"]!, { type: "Polygon", coordinates: [[[0, 0], [1, 1]]] }, false)).rejects.toThrow(/at least 3 corners/);
    await expect(saveBoundary(db, stranger, farm, ids["Block C"]!, square, false)).rejects.toThrow(/not a member/);
    await expect(saveBoundary(db, worker, farm, ids["Block C"]!, square, false)).rejects.toThrow(/permission/);
  });
  it("exports and re-imports GeoJSON, matching blocks by name", async () => {
    const fc = await exportGeoJson(db, owner, farm);
    expect(fc.features).toHaveLength(1);
    const res = await importGeoJson(db, owner, farm, {
      type: "FeatureCollection",
      features: [
        { type: "Feature", properties: { name: "block a" }, geometry: square },
        { type: "Feature", properties: { name: "Nowhere" }, geometry: square },
      ],
    });
    expect(res.matched).toEqual(["Block A"]);
    expect(res.skipped[0]).toMatch(/Nowhere: no block/);
  });
});

describe("weather", () => {
  const ok = vi.fn(async () => new Response(JSON.stringify(FIXTURE), { status: 200 }));
  const down = vi.fn(async () => {
    throw new TypeError("fetch failed");
  });

  it("asks for a location first", async () => {
    expect((await getWeather(db, owner, farm, { fetchImpl: ok as unknown as typeof fetch })).status).toBe("no_location");
  });
  it("fetches, caches for an hour, and alerts using the farm's thresholds", async () => {
    await updateFarmOptions(db, owner, farm, { latitude: "41.0", longitude: "38.0", rotationYears: "3", frostC: "0" });
    const now = new Date("2026-11-13T08:00:00Z");
    const w = await getWeather(db, owner, farm, { fetchImpl: ok as unknown as typeof fetch, now });
    expect(w.status).toBe("ok");
    if (w.status === "ok") {
      expect(w.days).toHaveLength(4);
      expect(w.alerts.map((a) => a.kind)).toEqual(["heat", "rain", "wind"]); // frost threshold 0 °C → 1.5 °C is no frost
    }
    const callUrl = String((ok.mock.calls[0] as unknown[])[0]);
    expect(callUrl).toContain("latitude=41");
    expect(callUrl).toContain("timezone=Europe%2FIstanbul");
    await getWeather(db, worker, farm, { fetchImpl: ok as unknown as typeof fetch, now: new Date("2026-11-13T08:30:00Z") });
    expect(ok).toHaveBeenCalledTimes(1); // served from cache
  });
  it("shows the last forecast, marked old, when the provider is down", async () => {
    const w = await getWeather(db, owner, farm, { fetchImpl: down as unknown as typeof fetch, now: new Date("2026-11-13T12:00:00Z") });
    expect(w.status).toBe("stale");
    if (w.status === "stale") expect(w.error).toMatch(/Couldn't reach/);
  });
  it("rejects bad coordinates", async () => {
    await expect(updateFarmOptions(db, owner, farm, { latitude: "95", longitude: "38" })).rejects.toThrow(/Latitude/);
    await expect(updateFarmOptions(db, owner, farm, { latitude: "41" })).rejects.toThrow(/both/);
    await expect(updateFarmOptions(db, worker, farm, { latitude: "41", longitude: "38" })).rejects.toThrow(/permission/);
  });
});

describe("offline field mode", () => {
  it("gives workers a snapshot with stage instructions and only their tasks' data", async () => {
    await createTasks(db, owner, farm, { title: "Check trees", dueOn: "2026-01-01", assignedTo: worker });
    const s = await fieldSnapshot(db, worker, farm);
    expect(s.can).toEqual({ completeTasks: true, harvest: true, log: true, apply: true });
    expect(s.tasks.find((t) => t.title === "Check trees")).toMatchObject({ mine: true });
    expect(s.batches.map((b) => b.code)).toContain("HZ-26");
    expect(JSON.stringify(s)).not.toMatch(/minor|Karadeniz/); // no money in the phone cache
    await expect(fieldSnapshot(db, stranger, farm)).rejects.toThrow();
  });

  it("applies queued changes once, even when the phone retries", async () => {
    const task = (await listTasks(db, owner, farm, { status: "open" })).find((t) => t.title === "Check trees")!;
    const batch = [
      { key: "k-harvest-0001", type: "harvest", data: { plantingId: ids["HZ-26"], harvestedOn: "2026-09-01", quantity: "42.5", unit: "kg" } },
      { key: "k-log-000001", type: "log", data: { loggedOn: "2026-09-01", kind: "question", note: "Bark split on tree 12?" } },
      { key: "k-task-00001", type: "task_done", data: { taskId: task.id, note: "done offline" } },
      { key: "bad", type: "harvest", data: {} },
      { key: "k-forged-0001", type: "harvest", data: { plantingId: "00000000-0000-0000-0000-000000000000", harvestedOn: "2026-09-01", quantity: "1", unit: "kg" } },
    ];
    const first = await applyMutations(db, worker, farm, batch);
    expect(first.map((r) => r.status)).toEqual(["applied", "applied", "applied", "rejected", "rejected"]);
    const second = await applyMutations(db, worker, farm, batch);
    expect(second.map((r) => r.status)).toEqual(["duplicate", "duplicate", "duplicate", "rejected", "rejected"]);
    const hz26 = (await harvestReport(db, owner, farm)).recent.filter((h) => h.batch_code === "HZ-26");
    expect(hz26).toHaveLength(1);
    expect((await listLogs(db, owner, farm, { needsOwner: true })).filter((l) => l.note.startsWith("Bark split"))).toHaveLength(1);
  });

  it("re-checks permissions at sync time (removed or downgraded users)", async () => {
    await db.query(`UPDATE memberships SET role='viewer' WHERE farm_id=$1 AND user_id=$2`, [farm, worker]);
    const r = await applyMutations(db, worker, farm, [{ key: "k-after-demote", type: "log", data: { loggedOn: "2026-09-02", kind: "observation", note: "x" } }]);
    expect(r[0]).toMatchObject({ status: "rejected", message: expect.stringMatching(/permission/) });
    await db.query(`UPDATE memberships SET role='worker' WHERE farm_id=$1 AND user_id=$2`, [farm, worker]);
    await expect(applyMutations(db, stranger, farm, [])).rejects.toThrow(/not a member/);
  });
});

describe("reports and yield", () => {
  it("yield per hectare uses the block's own area unit", async () => {
    const r = await farmReport(db, owner, farm, null, null);
    const a = r.yieldByBlock.find((b) => b.name === "Block A" && b.unit === "kg")!;
    expect(a.hectares).toBe(2);
    expect(a.total).toBe(1442.5);
    expect(a.perHectare).toBe(721.25);
  });
  it("estimates the growing batch from finished history, with its source batches", async () => {
    const [e] = await yieldEstimateForBatch(db, owner, farm, ids["HZ-26"]!);
    expect(e!.estimate).toMatchObject({ ok: true, perPlant: { median: 3.5, low: 3, high: 4 }, projected: { median: 525, low: 450, high: 600 } });
  });
  it("says 'not enough data' for crops without history", async () => {
    const [e] = await yieldEstimateForBatch(db, owner, farm, ids["PEP-26"]!);
    expect(e!.estimate.ok).toBe(false);
  });
  it("CSV export is Excel-friendly and guards against formula injection", () => {
    const csv = toCsv(["a", "b"], [["=HYPERLINK(\"x\")", "-12.5"], ["Çay, şeker", null]]);
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
    expect(csv).toContain("-12.5");
    expect(csv).toContain(`"Çay, şeker"`);
  });
});

describe("photo check", () => {
  const img = new Uint8Array(5000).fill(7).buffer;
  it("sends the photo to Gemini with strict no-diagnosis rules", async () => {
    vi.stubEnv("GEMINI_API_KEY", "k");
    const f = vi.fn(async (_u: string | URL | Request, init?: RequestInit) => {
      void _u;
      void init;
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "1. What I can see…" }] } }] }), { status: 200 });
    });
    const out = await checkPhoto(db, worker, farm, { bytes: img, mime: "image/jpeg", note: "yellow leaves", plantingId: ids["HZ-26"] }, f as unknown as typeof fetch);
    expect(out).toContain("What I can see");
    const body = JSON.parse(String(f.mock.calls[0]![1]!.body));
    expect(body.systemInstruction.parts[0].text).toMatch(/never name pesticides/);
    expect(body.contents[0].parts[0].text).toContain("Hazelnut — Tombul (batch HZ-26");
    expect(body.contents[0].parts[1].inline_data.mime_type).toBe("image/jpeg");
    vi.unstubAllEnvs();
  });
  it("refuses wrong file types, viewers, and farms that switched it off", async () => {
    vi.stubEnv("GEMINI_API_KEY", "k");
    await expect(checkPhoto(db, worker, farm, { bytes: img, mime: "application/pdf" }, vi.fn())).rejects.toThrow(/JPEG/);
    await expect(checkPhoto(db, viewer, farm, { bytes: img, mime: "image/jpeg" }, vi.fn())).rejects.toThrow(/permission/);
    await updateFarmOptions(db, owner, farm, { latitude: "41", longitude: "38", photoChecks: false });
    await expect(checkPhoto(db, worker, farm, { bytes: img, mime: "image/jpeg" }, vi.fn())).rejects.toThrow(/switched off/);
    vi.unstubAllEnvs();
  });
});

describe("farm currency", () => {
  it("validates the currency code", async () => {
    await expect(updateFarm(db, owner, farm, { name: "V11 farm", currency: "XXQ" })).rejects.toThrow(/currency/i);
  });
});
