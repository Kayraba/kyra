// Crop library, feeding plans, schedules → tasks, successions, seed order list, dashboard.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openEmbedded, openPostgres, type Database } from "@/server/db-core";
import { createUser } from "@/server/auth-core";
import { acceptInvite, createFarm, createInvite } from "@/server/farms";
import { loadWorkbook, saveWorkbook } from "@/server/workbook";
import { addFromLibrary, batchSchedule, createScheduleTasks, feedingDue, getFeedPlan, saveFeedPlan, seasonPlan } from "@/server/cropbook";
import { assignBlock, createSuccession, dashboard, previewSuccession, rescheduleTask, seedOrder } from "@/server/season";
import { getCrop, getBatch, listTasks } from "@/server/operations";
import { LIBRARY } from "@/domain/library";
import { addDays, todayIn } from "@/domain/dates";

let db: Database;
let owner: string, worker: string, stranger: string, farm: string;
const today = todayIn("Europe/Istanbul");

beforeAll(async () => {
  db = process.env.TEST_DATABASE_URL ? await openPostgres(process.env.TEST_DATABASE_URL) : await openEmbedded();
  const u = async (e: string) => (await createUser(db, { name: e.split("@")[0]!, email: e, password: "a long password 1" })).id;
  owner = await u("own12@example.com");
  worker = await u("wrk12@example.com");
  stranger = await u("str12@example.com");
  farm = (await createFarm(db, owner, { name: "V12", timezone: "Europe/Istanbul", currency: "TRY" })).id;
  await acceptInvite(db, worker, (await createInvite(db, owner, farm, "worker")).token);
});
afterAll(async () => db.close());

describe("crop library", () => {
  it("adds nothing until asked, then copies profile, stages and feeding plan", async () => {
    expect((await loadWorkbook(db, owner, farm)).crops).toEqual([]);
    const id = await addFromLibrary(db, owner, farm, "habanero");
    const { crop, stages } = await getCrop(db, owner, farm, id);
    const lib = LIBRARY.find((c) => c.key === "habanero")!;
    expect(crop).toMatchObject({ name: "Habanero pepper", family: "Solanaceae", nursery_days: 49, days_to_harvest: 140, library_key: "habanero" });
    expect(crop.profile?.factors.temperature).toBe(lib.profile.factors.temperature);
    expect(stages.map((s) => s.name)).toEqual(lib.stages.map((s) => s.name));
    expect((await getFeedPlan(db, farm, id)).length).toBe(lib.feeding.length);
  });
  it("refuses duplicates unless a variety is given; workers and outsiders can't add", async () => {
    await expect(addFromLibrary(db, owner, farm, "habanero")).rejects.toThrow(/already on your farm/);
    await addFromLibrary(db, owner, farm, "habanero", "Red Savina");
    await expect(addFromLibrary(db, worker, farm, "okra")).rejects.toThrow(/permission/);
    await expect(addFromLibrary(db, stranger, farm, "okra")).rejects.toThrow(/not a member/);
    for (const k of ["cucumber", "tomato", "african-eggplant", "aubergine", "okra", "lettuce"]) await addFromLibrary(db, owner, farm, k);
    expect((await loadWorkbook(db, owner, farm)).crops).toHaveLength(8);
  });
  it("the farm's copy is editable: feeding plan is replaced and validated", async () => {
    const tom = (await loadWorkbook(db, owner, farm)).refs.crops.find((c) => c.label === "Tomato")!.id;
    await saveFeedPlan(db, owner, farm, tom, [{ day: 30, feed: "Compost", stage: "Bed prep" }, { day: 60, repeatEveryDays: 14, repeatUntilDay: 120, feed: "Potash", how: "per label" }]);
    expect((await getFeedPlan(db, farm, tom)).map((f) => f.feed)).toEqual(["Compost", "Potash"]);
    await expect(saveFeedPlan(db, owner, farm, tom, [{ day: 60, repeatEveryDays: 14, feed: "x" }])).rejects.toThrow(/repeats stop/);
    await expect(saveFeedPlan(db, worker, farm, tom, [])).rejects.toThrow(/permission/);
  });
});

describe("batch schedule → tasks", () => {
  let batchId: string;
  it("counts days from the nursery sowing date and lists nursery, transplant, feeding, stages and harvest", async () => {
    const sown = addDays(today, -10);
    const planted = addDays(today, 25);
    const r = await saveWorkbook(db, owner, farm, {
      blocks: [{ key: "b", values: { name: "Garden", area: "100", area_unit: "m2" } }],
      plantings: [{ key: "p", values: { batch_code: "TOM-A", crop: "Tomato", block: "Garden", sown_on: sown, planted_on: planted, quantity: "200", quantity_unit: "plants", status: "planned" } }],
    });
    expect(r.ok).toBe(true);
    batchId = (await loadWorkbook(db, owner, farm)).plantings.find((p) => p.values.batch_code === "TOM-A")!.id!;
    const d = await getBatch(db, owner, farm, batchId);
    expect(d.stage.day).toBe(10); // from sowing, not planting
    expect(d.harvest).toMatchObject({ date: addDays(sown, 100), source: "crop" });
    const s = await batchSchedule(db, owner, farm, batchId);
    const titles = s.items.map((i) => i.title);
    expect(titles).toContain("Sow in the nursery");
    expect(titles).toContain("Transplant into the field");
    expect(titles).toContain("Harvest starts");
    expect(titles.some((t) => t.startsWith("Feed: Potash"))).toBe(true);
    expect(titles.some((t) => t.startsWith("New stage:"))).toBe(true);
    // Sowing and the first stage share a day: listed once, with the stage folded in.
    expect(s.items.filter((i) => i.date === sown)).toHaveLength(1);
    expect(s.items.find((i) => i.title === "Sow in the nursery")!.details).toMatch(/Stage: Germination/);
    expect(s.items.find((i) => i.title === "Sow in the nursery")!.past).toBe(true);
  });
  it("creates tasks for upcoming steps only, once", async () => {
    const first = await createScheduleTasks(db, owner, farm, batchId);
    expect(first.created).toBeGreaterThan(3);
    expect((await createScheduleTasks(db, owner, farm, batchId)).created).toBe(0);
    const tasks = await listTasks(db, owner, farm, { status: "open" });
    expect(tasks.find((t) => t.title === "TOM-A: Transplant into the field")?.due_on).toBe(addDays(today, 25));
    expect(tasks.some((t) => t.title === "TOM-A: Sow in the nursery")).toBe(false); // in the past
    expect((await batchSchedule(db, owner, farm, batchId)).items.filter((i) => !i.past).every((i) => i.taskExists)).toBe(true);
    await expect(createScheduleTasks(db, worker, farm, batchId)).rejects.toThrow(/permission/);
  });
  it("tasks can be moved to another day by managers only", async () => {
    const t = (await listTasks(db, owner, farm, { status: "open" }))[0]!;
    await rescheduleTask(db, owner, farm, t.id, addDays(today, 3));
    expect((await listTasks(db, owner, farm, { status: "open" })).find((x) => x.id === t.id)!.due_on).toBe(addDays(today, 3));
    await expect(rescheduleTask(db, worker, farm, t.id, today)).rejects.toThrow(/permission/);
  });
  it("lists feeding due this week", async () => {
    const due = await feedingDue(db, owner, farm, 400);
    expect(due.some((d) => d.batchCode === "TOM-A")).toBe(true);
  });
});

describe("successions and seeds", () => {
  it("previews plantings every N days with plants from block area and spacing", async () => {
    const okra = (await loadWorkbook(db, owner, farm)).refs.crops.find((c) => c.label === "Okra")!.id;
    const garden = (await loadWorkbook(db, owner, farm)).refs.blocks[0]!.id;
    const p = await previewSuccession(db, owner, farm, { cropId: okra, firstSowing: "2027-04-01", count: 3, everyDays: 21, blockId: garden });
    expect(p.rows.map((r) => r.plantedOn)).toEqual(["2027-04-01", "2027-04-22", "2027-05-13"]);
    expect(p.rows[0]!.sownOn).toBeNull(); // okra is sown directly
    expect(p.plants).toBe(333); // 100 m² ÷ (0.40 × 0.75)
    expect(p.seeds).toBe(Math.ceil((333 / 0.7) * 1.15));
    const made = await createSuccession(db, owner, farm, { cropId: okra, firstSowing: "2027-04-01", count: 3, everyDays: 21, blockId: garden });
    expect(made.codes).toEqual(["OKR-27-01", "OKR-27-02", "OKR-27-03"]);
    const again = await createSuccession(db, owner, farm, { cropId: okra, firstSowing: "2027-06-01", count: 1, everyDays: 0 });
    expect(again.codes).toEqual(["OKR-27-04"]);
    await expect(createSuccession(db, worker, farm, { cropId: okra, firstSowing: "2027-04-01", count: 1, everyDays: 0 })).rejects.toThrow(/permission/);
  });
  it("seed order list sums planned plants per crop and flags batches without a quantity", async () => {
    const rows = await seedOrder(db, owner, farm);
    const okra = rows.find((r) => r.label === "Okra")!;
    expect(okra).toMatchObject({ batches: 4, plants: 999, missing: 1, germination_pct: 70, seed_status: "to_order" });
    const { setSeedStatus } = await import("@/server/season");
    await setSeedStatus(db, owner, farm, okra.crop_id, "ordered");
    expect((await seedOrder(db, owner, farm)).find((r) => r.label === "Okra")!.seed_status).toBe("ordered");
    await expect(setSeedStatus(db, worker, farm, okra.crop_id, "received")).rejects.toThrow(/permission/);
    expect(okra.seeds).toBe(Math.ceil((999 / 0.7) * 1.15));
  });
  it("a batch can be placed into a block", async () => {
    const wb = await loadWorkbook(db, owner, farm);
    const b = wb.plantings.find((p) => p.values.batch_code === "OKR-27-04")!;
    // Sharing a block is a warning to look at first; confirming the preview saves it.
    const first = await assignBlock(db, owner, farm, b.id!, wb.refs.blocks[0]!.id);
    const done = first.ok ? first : await assignBlock(db, owner, farm, b.id!, wb.refs.blocks[0]!.id, { token: first.preview.token });
    expect(done.ok).toBe(true);
    expect((await loadWorkbook(db, owner, farm)).plantings.find((p) => p.id === b.id)!.values.block).toBe("Garden");
  });
});

describe("season plan and dashboard", () => {
  it("planned revenue uses the farm's own yield and price; workers never see money", async () => {
    const wb = await loadWorkbook(db, owner, farm);
    const tom = wb.crops.find((c) => c.values.name === "Tomato")!;
    expect((await saveWorkbook(db, owner, farm, { crops: [{ ...tom, values: { ...tom.values, yield_per_plant: "2,5", yield_unit: "kg", planned_price: "30" } }] })).ok).toBe(true);
    expect((await loadWorkbook(db, owner, farm)).crops.find((c) => c.values.name === "Tomato")!.values.planned_price).toBe("30.00");
    const plan = await seasonPlan(db, owner, farm);
    const a = plan.rows.find((r) => r.code === "TOM-A")!;
    expect(a).toMatchObject({ plannedHarvest: "500 kg", plannedRevenue: 1500000, art: "tomato" });
    expect(a.segments.length).toBeGreaterThan(3);
    const w = (await seasonPlan(db, worker, farm)).rows.find((r) => r.code === "TOM-A")!;
    expect(w.plannedRevenue).toBeNull();
    expect(w.actualRevenue).toBeNull();
  });
  it("dashboard totals, months, occupancy, distribution and workload", async () => {
    const year = Number(today.slice(0, 4));
    const d = await dashboard(db, owner, farm, year);
    expect(d.revenueByMonth).toHaveLength(12);
    expect(d.occupancy).toHaveLength(12);
    expect(d.workload).toHaveLength(26);
    expect(d.kpis.openTasks).toBeGreaterThan(0);
    expect(d.workload.reduce((s, w) => s + w.nursery + w.planting + w.feeding + w.harvest + w.other, 0)).toBeGreaterThan(0);
    expect(d.workload.reduce((s, w) => s + w.planting, 0)).toBeGreaterThan(0);
    const total = d.revenueByMonth.reduce((s, m) => s + m.planned, 0);
    expect(total).toBe(d.kpis.plannedRevenue); // KPI = sum of the monthly bars
    const next = await dashboard(db, owner, farm, year + 1);
    const all = d.kpis.plannedRevenue! + next.kpis.plannedRevenue!;
    expect(Math.abs(all - 1500000)).toBeLessThanOrEqual(24); // TOM-A's planned 15,000.00 lands across the two years (rounding per month)
    expect((await dashboard(db, worker, farm, year)).kpis.plannedRevenue).toBeNull();
    await expect(dashboard(db, stranger, farm, year)).rejects.toThrow(/not a member/);
  });
});
