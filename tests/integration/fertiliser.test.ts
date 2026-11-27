// Fertiliser: the farm's own products, the owner's rates on feeding steps, recorded applications,
// nutrient totals, schedule links, offline sync and backup.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openEmbedded, openPostgres, type Database } from "@/server/db-core";
import { createUser } from "@/server/auth-core";
import { acceptInvite, createFarm, createInvite } from "@/server/farms";
import { loadWorkbook, saveWorkbook } from "@/server/workbook";
import { addFromLibrary, batchSchedule, createScheduleTasks, feedingDue, getFeedPlan, saveFeedPlan, scheduleKey, upcomingSteps } from "@/server/cropbook";
import { applicationOptions, applicationReport, deleteApplication, fertiliserNeeds, listFertilisers, recordApplication, removeFertiliser, restoreFertiliser, saveFertiliser } from "@/server/fertiliser";
import { applyMutations, fieldSnapshot } from "@/server/field";
import { deleteFarm, exportFarm, restoreFarm } from "@/server/backup";
import { listTasks } from "@/server/operations";
import { addDays, todayIn } from "@/domain/dates";

let db: Database;
let owner: string, manager: string, worker: string, viewer: string, stranger: string;
let farm: string, otherFarm: string;
let tomato: string, npk: string, liquid: string, potash: string;
let batch: string, plain: string, garden: string;
const today = todayIn("UTC");
const sown = addDays(today, -40);

beforeAll(async () => {
  db = process.env.TEST_DATABASE_URL ? await openPostgres(process.env.TEST_DATABASE_URL) : await openEmbedded();
  const u = async (e: string) => (await createUser(db, { name: e.split("@")[0]!, email: e, password: "a long password 1" })).id;
  owner = await u("own-f@example.com");
  manager = await u("man-f@example.com");
  worker = await u("wrk-f@example.com");
  viewer = await u("view-f@example.com");
  stranger = await u("str-f@example.com");
  farm = (await createFarm(db, owner, { name: "Fert", timezone: "UTC" })).id;
  otherFarm = (await createFarm(db, stranger, { name: "Elsewhere", timezone: "UTC" })).id;
  for (const [id, role] of [[manager, "manager"], [worker, "worker"], [viewer, "viewer"]] as const) await acceptInvite(db, id, (await createInvite(db, owner, farm, role)).token);
  tomato = await addFromLibrary(db, owner, farm, "tomato");
  const r = await saveWorkbook(db, owner, farm, {
    blocks: [{ key: "g", values: { name: "Garden", area: "0.2", area_unit: "ha" } }],
    plantings: [
      // 300 plants at 50 × 100 cm = 150 m², less than the 2000 m² block.
      { key: "a", values: { batch_code: "TOM-1", crop: "Tomato", block: "Garden", sown_on: sown, planted_on: addDays(sown, 30), quantity: "300", quantity_unit: "plants", spacing_cm: "50", row_spacing_cm: "100", status: "growing" } },
      // No plants, no block: nothing to work an amount out from.
      { key: "b", values: { batch_code: "TOM-2", crop: "Tomato", planted_on: addDays(today, -5), spacing_cm: "", row_spacing_cm: "", status: "growing" } },
    ],
  });
  expect(r.ok).toBe(true);
  const wb = await loadWorkbook(db, owner, farm);
  batch = wb.plantings.find((p) => p.values.batch_code === "TOM-1")!.id!;
  plain = wb.plantings.find((p) => p.values.batch_code === "TOM-2")!.id!;
  garden = wb.refs.blocks[0]!.id;
});
afterAll(async () => db.close());

describe("fertiliser products", () => {
  it("starts with none; owners and managers add the farm's own products", async () => {
    expect(await listFertilisers(db, owner, farm)).toEqual([]);
    npk = await saveFertiliser(db, owner, farm, { name: "NPK 15-15-15", form: "granular", n: "15", p: "15", k: "15" });
    potash = await saveFertiliser(db, manager, farm, { name: "Sulphate of potash", n: "0", p: "0", k: "50", otherNutrients: "18% S" });
    liquid = await saveFertiliser(db, owner, farm, { name: "Seaweed feed", form: "liquid", n: "4,5", p: "2", k: "6" });
    const list = await listFertilisers(db, worker, farm); // everyone on the farm can see them
    expect(list.map((f) => [f.name, f.unit, f.n_pct])).toEqual([["NPK 15-15-15", "kg", 15], ["Seaweed feed", "L", 4.5], ["Sulphate of potash", "kg", 0]]);
  });
  it("checks names, the label analysis and who may edit", async () => {
    await expect(saveFertiliser(db, owner, farm, { name: "npk 15-15-15" })).rejects.toThrow(/already in your products/);
    await expect(saveFertiliser(db, owner, farm, { name: "Impossible", n: "60", p: "30", k: "20" })).rejects.toThrow(/more than 100%/);
    await expect(saveFertiliser(db, owner, farm, { name: "  " })).rejects.toThrow(/name/);
    await expect(saveFertiliser(db, owner, farm, { name: "Bad", n: "abc" })).rejects.toThrow(/N %/);
    await expect(saveFertiliser(db, worker, farm, { name: "Urea", n: "46" })).rejects.toThrow(/permission/);
    await expect(saveFertiliser(db, viewer, farm, { name: "Urea", n: "46" })).rejects.toThrow(/permission/);
    await expect(saveFertiliser(db, stranger, farm, { name: "Urea", n: "46" })).rejects.toThrow(/not a member/);
    await expect(listFertilisers(db, stranger, farm)).rejects.toThrow(/not a member/);
  });
  it("edits a product, with protection against two people saving at once", async () => {
    const before = (await listFertilisers(db, owner, farm)).find((f) => f.id === potash)!;
    await saveFertiliser(db, owner, farm, { id: potash, revision: before.revision, name: "Sulphate of potash", k: "50", otherNutrients: "17% S", notes: "Blue bag" });
    expect((await listFertilisers(db, owner, farm)).find((f) => f.id === potash)).toMatchObject({ other_nutrients: "17% S", notes: "Blue bag", revision: before.revision + 1 });
    await expect(saveFertiliser(db, manager, farm, { id: potash, revision: before.revision, name: "Sulphate of potash", k: "48" })).rejects.toThrow(/Someone else changed/);
  });
});

describe("recording applications", () => {
  it("workers record what they applied; the batch's own area is kept with it", async () => {
    const r = await recordApplication(db, worker, farm, { appliedOn: today, fertiliserId: npk, plantingId: batch, amount: "3", unit: "kg", method: "side_dress", notes: "Ring around each plant" });
    expect(r.created).toBe(true);
    const rep = await applicationReport(db, owner, farm);
    expect(rep.rows).toHaveLength(1);
    expect(rep.rows[0]).toMatchObject({
      product: "NPK 15-15-15", amount: 3, unit: "kg", kg: 3, nutrients: { n: 0.45, p: 0.45, k: 0.45 },
      area_m2: 150, area_source: "spacing", productPerHa: 200, batch_code: "TOM-1", block_name: "Garden", method: "side_dress", recorded_by_name: "wrk-f", scheduled: false,
    });
  });
  it("uses the block's area for a whole-block application, or the area that was entered", async () => {
    await recordApplication(db, owner, farm, { appliedOn: addDays(today, -3), fertiliserId: potash, blockId: garden, amount: "500", unit: "g", method: "broadcast" });
    await recordApplication(db, owner, farm, { appliedOn: addDays(today, -2), fertiliserId: potash, blockId: garden, amount: "2", unit: "kg", area: "0,05", areaUnit: "ha" });
    const rows = (await applicationReport(db, owner, farm, { blockId: garden })).rows.filter((x) => x.product === "Sulphate of potash");
    expect(rows.map((x) => [x.amount, x.unit, x.kg, x.area_m2, x.area_source, x.productPerHa])).toEqual([
      [2, "kg", 2, 500, "entered", 40],
      [500, "g", 0.5, 2000, "block", 2.5],
    ]);
  });
  it("a liquid needs a density before nutrients are worked out — never guessed", async () => {
    await recordApplication(db, manager, farm, { appliedOn: today, fertiliserId: liquid, plantingId: batch, amount: "750", unit: "mL", method: "foliar" });
    let row = (await applicationReport(db, owner, farm)).rows.find((x) => x.product === "Seaweed feed")!;
    expect(row).toMatchObject({ kg: null, nutrients: null, productPerHa: 50, productUnit: "L" }); // 0.75 L on 150 m²
    expect((await applicationReport(db, owner, farm)).total.unknown).toBe(1);
    const f = (await listFertilisers(db, owner, farm)).find((x) => x.id === liquid)!;
    await saveFertiliser(db, owner, farm, { id: liquid, revision: f.revision, name: f.name, form: "liquid", unit: "L", n: "4.5", p: "2", k: "6", density: "1,2" });
    row = (await applicationReport(db, owner, farm)).rows.find((x) => x.product === "Seaweed feed")!;
    expect(row.kg).toBeCloseTo(0.9, 6);
    expect(row.nutrients).toEqual({ n: 0.041, p: 0.018, k: 0.054 });
  });
  it("refuses wrong units, future dates, missing targets and other farms' records", async () => {
    const base = { appliedOn: today, fertiliserId: npk, plantingId: batch, amount: "1", unit: "kg" };
    await expect(recordApplication(db, owner, farm, { ...base, unit: "L" })).rejects.toThrow(/measured by weight/);
    await expect(recordApplication(db, owner, farm, { ...base, fertiliserId: liquid, unit: "kg" })).rejects.toThrow(/measured by volume/);
    await expect(recordApplication(db, owner, farm, { ...base, amount: "0" })).rejects.toThrow(/more than 0/);
    await expect(recordApplication(db, owner, farm, { ...base, amount: "lots" })).rejects.toThrow(/more than 0/);
    await expect(recordApplication(db, owner, farm, { ...base, appliedOn: addDays(today, 3) })).rejects.toThrow(/future/);
    await expect(recordApplication(db, owner, farm, { ...base, appliedOn: "2026-02-31" })).rejects.toThrow(/date/);
    await expect(recordApplication(db, owner, farm, { ...base, plantingId: "" })).rejects.toThrow(/batch or the block/);
    await expect(recordApplication(db, owner, farm, { ...base, method: "magic" })).rejects.toThrow(/how it was applied/);
    await expect(recordApplication(db, owner, farm, { ...base, area: "-4" })).rejects.toThrow(/area/);
    await expect(recordApplication(db, viewer, farm, base)).rejects.toThrow(/permission/);
    await expect(recordApplication(db, stranger, farm, base)).rejects.toThrow(/not a member/);
    // The stranger's own farm can't use this farm's product or batch, even with the real ids.
    await expect(recordApplication(db, stranger, otherFarm, base)).rejects.toThrow(/not on this farm/);
    const theirs = await saveFertiliser(db, stranger, otherFarm, { name: "Theirs", n: "10" });
    await expect(recordApplication(db, owner, farm, { ...base, fertiliserId: theirs })).rejects.toThrow(/not on this farm/);
    await expect(db.query(`INSERT INTO fertiliser_applications (farm_id, applied_on, fertiliser_id, planting_id, amount, unit) VALUES ($1,$2,$3,$4,1,'kg')`, [farm, today, theirs, batch])).rejects.toThrow();
  });
  it("pressing save twice records it once", async () => {
    const before = (await applicationReport(db, owner, farm)).rows.length;
    const input = { appliedOn: today, fertiliserId: npk, plantingId: plain, amount: "1.5", unit: "kg", idempotencyKey: "same-key-123" };
    expect((await recordApplication(db, owner, farm, input)).created).toBe(true);
    expect((await recordApplication(db, owner, farm, input)).created).toBe(false);
    const rows = (await applicationReport(db, owner, farm)).rows;
    expect(rows).toHaveLength(before + 1);
    expect(rows.find((x) => x.batch_code === "TOM-2")).toMatchObject({ area_m2: null, area_source: null, productPerHa: null, block_name: null });
  });
  it("adds nutrients up per product, per batch and per block, with rates per hectare", async () => {
    const rep = await applicationReport(db, owner, farm);
    expect(rep.byProduct.map((p) => [p.product, p.total, p.unit, p.applications])).toEqual([["NPK 15-15-15", 4.5, "kg", 2], ["Seaweed feed", 0.75, "L", 1], ["Sulphate of potash", 2.5, "kg", 2]]);
    const b = rep.byBatch.find((x) => x.label === "TOM-1")!;
    expect(b).toMatchObject({ applications: 2, n: 0.491, p: 0.468, k: 0.504, areaM2: 150, unknown: 0 });
    expect(b.perHa).toEqual({ n: 32.7, p: 31.2, k: 33.6 });
    expect(rep.byBatch.find((x) => x.label === "TOM-2")).toMatchObject({ n: 0.225, areaM2: null, perHa: null });
    const g = rep.byBlock.find((x) => x.label === "Garden")!;
    expect(g).toMatchObject({ applications: 4, k: 1.754, areaM2: 2000 });
    expect(g.perHa!.k).toBe(8.8);
    // Filters
    expect((await applicationReport(db, owner, farm, { from: addDays(today, -2), to: addDays(today, -2) })).rows).toHaveLength(1);
    expect((await applicationReport(db, owner, farm, { plantingId: plain })).rows).toHaveLength(1);
  });
  it("only owners and managers remove an application", async () => {
    const row = (await applicationReport(db, owner, farm, { plantingId: plain })).rows[0]!;
    await expect(deleteApplication(db, worker, farm, row.id)).rejects.toThrow(/permission/);
    await expect(deleteApplication(db, stranger, otherFarm, row.id)).rejects.toThrow(/already removed/);
    await deleteApplication(db, manager, farm, row.id);
    expect((await applicationReport(db, owner, farm, { plantingId: plain })).rows).toHaveLength(0);
  });
});

describe("the owner's own rates on the feeding plan", () => {
  let stepKey: string;
  it("multiplies the owner's rate by the batch's plants or area — and says what is missing otherwise", async () => {
    await saveFeedPlan(db, owner, farm, tomato, [
      { day: 42, feed: "Top dressing", stage: "Vegetative", fertiliserId: npk, rate: "10", rateBasis: "plant" },
      { day: 44, repeatEveryDays: 14, repeatUntilDay: 72, feed: "Potash", fertiliserId: potash, rate: "200", rateBasis: "ha" },
      { day: 70, feed: "Seaweed", fertiliserId: liquid },
    ]);
    const s = await batchSchedule(db, owner, farm, batch);
    const feeds = s.items.filter((i) => i.kind === "feed");
    expect(feeds.map((f) => f.title)).toEqual(["Feed: Top dressing", "Feed: Potash", "Feed: Potash", "Feed: Seaweed", "Feed: Potash"]);
    expect(feeds[0]!.plan).toMatchObject({ product: "NPK 15-15-15", rate: "10 g per plant", amount: 3, unit: "kg", basis: "10 g per plant × 300 plants" });
    expect(feeds[1]!.plan).toMatchObject({ rate: "200 kg per hectare", amount: 3, unit: "kg", basis: "200 kg per hectare × 0.015 ha" });
    expect(feeds[3]!.plan).toMatchObject({ product: "Seaweed feed", rate: null, amount: null });
    const bare = (await batchSchedule(db, owner, farm, plain)).items.filter((i) => i.kind === "feed");
    expect(bare[0]!.plan).toMatchObject({ amount: null, basis: "Add the number of plants to this batch to get the amount." });
    expect(bare[1]!.plan!.basis).toMatch(/block with an area/);
    stepKey = scheduleKey(batch, feeds[0]!.key);
    expect(feeds[0]!.date).toBe(addDays(sown, 42)); // two days from now
  });
  it("validates rates and products", async () => {
    const step = { day: 10, feed: "x" };
    await expect(saveFeedPlan(db, owner, farm, tomato, [{ ...step, rate: "5", rateBasis: "plant" }])).rejects.toThrow(/choose the product/);
    await expect(saveFeedPlan(db, owner, farm, tomato, [{ ...step, fertiliserId: npk, rate: "5" }])).rejects.toThrow(/per \(plant/);
    await expect(saveFeedPlan(db, owner, farm, tomato, [{ ...step, fertiliserId: npk, rate: "-1", rateBasis: "ha" }])).rejects.toThrow(/above 0/);
    const theirs = (await listFertilisers(db, stranger, otherFarm))[0]!.id;
    await expect(saveFeedPlan(db, owner, farm, tomato, [{ ...step, fertiliserId: theirs }])).rejects.toThrow(/not on this farm/);
    expect(await getFeedPlan(db, farm, tomato)).toHaveLength(3); // nothing was changed by the failed saves
  });
  it("puts the amount into the task, and keeps tasks linked when the plan is edited", async () => {
    await createScheduleTasks(db, owner, farm, batch, ["feed"]);
    const task = (await listTasks(db, owner, farm, { status: "open" })).find((t) => t.title === "TOM-1: Feed: Top dressing")!;
    expect(task.details).toBe("Vegetative\nApply: 3 kg of NPK 15-15-15 (10 g per plant × 300 plants)");
    // Edit the plan (same steps sent back with their ids, one reworded, one new): ids stay, so nothing is duplicated.
    const plan = await getFeedPlan(db, farm, tomato);
    const sameSteps = plan.map((p) => ({ id: p.id, day: p.day, repeatEveryDays: p.repeatEveryDays, repeatUntilDay: p.repeatUntilDay, stage: p.stage ?? "", feed: p.feed, how: p.feed === "Potash" ? "Along the drip line" : (p.how ?? ""), fertiliserId: p.fertiliserId, rate: p.rate, rateBasis: p.rateBasis }));
    await saveFeedPlan(db, owner, farm, tomato, [...sameSteps, { day: 100, feed: "Late feed" }]);
    const after = await getFeedPlan(db, farm, tomato);
    expect(after.slice(0, 3).map((p) => p.id)).toEqual(plan.map((p) => p.id));
    expect(after).toHaveLength(4);
    expect((await createScheduleTasks(db, owner, farm, batch, ["feed"])).created).toBe(1); // only the new step
  });
  it("recording against a step marks it applied, ticks its task off and takes it out of the workload", async () => {
    const before = (await upcomingSteps(db, farm, today)).length;
    expect((await applicationOptions(db, worker, farm)).steps.some((s) => s.key === stepKey)).toBe(true);
    const r = await recordApplication(db, worker, farm, { appliedOn: today, fertiliserId: npk, plantingId: batch, amount: "3", unit: "kg", scheduleKey: stepKey });
    expect(r).toMatchObject({ created: true, taskDone: true });
    const item = (await batchSchedule(db, owner, farm, batch)).items.find((i) => scheduleKey(batch, i.key) === stepKey)!;
    expect(item.appliedOn).toBe(today);
    const done = (await listTasks(db, owner, farm, { status: "done" })).find((t) => t.title === "TOM-1: Feed: Top dressing")!;
    expect(done).toMatchObject({ done_by_name: "wrk-f", completion_note: "Applied 3 kg of NPK 15-15-15" });
    expect((await applicationOptions(db, worker, farm)).steps.some((s) => s.key === stepKey)).toBe(false);
    expect((await feedingDue(db, owner, farm, 7)).find((f) => f.key === stepKey)?.appliedOn).toBe(today);
    expect((await upcomingSteps(db, farm, today)).length).toBe(before); // it was a task before, so the count of loose steps is unchanged
    expect((await applicationReport(db, owner, farm)).rows.find((x) => x.scheduled)).toMatchObject({ product: "NPK 15-15-15", batch_code: "TOM-1" });
  });
  it("a step of another batch is never linked, and a worker doesn't tick off someone else's task", async () => {
    const other = await recordApplication(db, owner, farm, { appliedOn: today, fertiliserId: npk, plantingId: plain, amount: "1", unit: "kg", scheduleKey: stepKey });
    expect(other.taskDone).toBe(false);
    expect((await applicationReport(db, owner, farm, { plantingId: plain })).rows[0]!.scheduled).toBe(false);
    const potashStep = (await batchSchedule(db, owner, farm, batch)).items.filter((i) => i.title === "Feed: Potash" && !i.past).at(-1)!;
    const key = scheduleKey(batch, potashStep.key);
    await db.query(`UPDATE tasks SET assigned_to=$3 WHERE farm_id=$1 AND source_key=$2`, [farm, key, manager]);
    const r = await recordApplication(db, worker, farm, { appliedOn: today, fertiliserId: potash, plantingId: batch, amount: "3", unit: "kg", scheduleKey: key });
    expect(r).toMatchObject({ created: true, taskDone: false });
    expect((await listTasks(db, owner, farm, { status: "open" })).some((t) => t.title === "TOM-1: Feed: Potash" && t.due_on === potashStep.date)).toBe(true);
  });
  it("adds up what the plans call for in the coming weeks", async () => {
    const needs = await fertiliserNeeds(db, owner, farm, 90);
    const p = needs.rows.find((x) => x.product === "Sulphate of potash")!;
    // TOM-1: three potash steps at 3 kg, one already recorded → 6 kg. TOM-2 has no area, so its steps are counted as "missing".
    expect(p).toMatchObject({ total: 6, unit: "kg", applications: 2 });
    expect(p.missing).toBeGreaterThan(0);
    expect(needs.rows.find((x) => x.product === "Seaweed feed")).toMatchObject({ total: 0, applications: 0 });
    await expect(fertiliserNeeds(db, stranger, farm)).rejects.toThrow(/not a member/);
  });
});

describe("removing products", () => {
  it("is refused while a feeding plan uses the product; used products are archived, unused ones deleted", async () => {
    await expect(removeFertiliser(db, owner, farm, npk)).rejects.toThrow(/feeding plan of Tomato/);
    await expect(removeFertiliser(db, worker, farm, npk)).rejects.toThrow(/permission/);
    const spare = await saveFertiliser(db, owner, farm, { name: "Typo product" });
    expect(await removeFertiliser(db, owner, farm, spare)).toBe("deleted");
    const used = await saveFertiliser(db, owner, farm, { name: "Old urea", n: "46" });
    await recordApplication(db, owner, farm, { appliedOn: addDays(today, -1), fertiliserId: used, blockId: garden, amount: "4", unit: "kg" });
    expect(await removeFertiliser(db, owner, farm, used)).toBe("archived");
    expect((await listFertilisers(db, owner, farm)).some((f) => f.id === used)).toBe(false);
    expect((await listFertilisers(db, owner, farm, true)).find((f) => f.id === used)).toMatchObject({ archived: true, uses: 1 });
    // Past records keep it; new applications can't use it until it is restored.
    expect((await applicationReport(db, owner, farm)).rows.some((x) => x.product === "Old urea")).toBe(true);
    await expect(recordApplication(db, owner, farm, { appliedOn: today, fertiliserId: used, blockId: garden, amount: "1", unit: "kg" })).rejects.toThrow(/removed from your products/);
    await restoreFertiliser(db, owner, farm, used);
    expect((await listFertilisers(db, owner, farm)).some((f) => f.id === used)).toBe(true);
  });
  it("won't switch a used product between weight and volume", async () => {
    const f = (await listFertilisers(db, owner, farm)).find((x) => x.id === npk)!;
    await expect(saveFertiliser(db, owner, farm, { id: npk, revision: f.revision, name: f.name, unit: "L", n: "15", p: "15", k: "15" })).rejects.toThrow(/new product/);
  });
});

describe("field mode and backup", () => {
  it("phones get products and due feeding steps, and send applications exactly once", async () => {
    const snap = await fieldSnapshot(db, worker, farm);
    expect(snap.can.apply).toBe(true);
    expect(snap.products.map((p) => p.name)).toContain("NPK 15-15-15");
    expect(JSON.stringify(snap)).not.toMatch(/price|minor/);
    const step = snap.feeding.find((f) => f.batchCode === "TOM-1" && f.title === "Potash");
    expect(step).toMatchObject({ fertiliserId: potash, amount: 3, unit: "kg" });
    expect(step!.apply).toBe("3 kg of Sulphate of potash (200 kg per hectare × 0.015 ha)");
    expect((await fieldSnapshot(db, viewer, farm)).can.apply).toBe(false);
    const change = [{ key: "phone-app-0001", type: "application", data: { appliedOn: today, fertiliserId: potash, plantingId: batch, amount: "3", unit: "kg", scheduleKey: step!.key } }];
    expect(await applyMutations(db, worker, farm, change)).toEqual([{ key: "phone-app-0001", status: "applied" }]);
    expect(await applyMutations(db, worker, farm, change)).toEqual([{ key: "phone-app-0001", status: "duplicate" }]);
    const bad = await applyMutations(db, viewer, farm, [{ key: "phone-app-0002", type: "application", data: { appliedOn: today, fertiliserId: potash, plantingId: batch, amount: "3", unit: "kg" } }]);
    expect(bad[0]).toMatchObject({ status: "rejected" });
    expect((await fieldSnapshot(db, worker, farm)).feeding.some((f) => f.key === step!.key)).toBe(false);
  });
  it("a full backup restores products, rates, applications and their schedule links", async () => {
    const backup = JSON.parse(JSON.stringify(await exportFarm(db, owner, farm)));
    expect(backup.version).toBe(4);
    const { farmId, counts } = await restoreFarm(db, owner, backup, "Fert copy");
    const src = await applicationReport(db, owner, farm);
    const copy = await applicationReport(db, owner, farmId);
    expect(counts.fertilisers).toBe((await listFertilisers(db, owner, farm, true)).length);
    expect(counts.fertiliser_applications).toBe(src.rows.length);
    expect(copy.total).toEqual(src.total);
    expect(copy.byBatch.map((b) => [b.label, b.n, b.p, b.k, b.perHa])).toEqual(src.byBatch.map((b) => [b.label, b.n, b.p, b.k, b.perHa]));
    const newBatch = (await loadWorkbook(db, owner, farmId)).plantings.find((p) => p.values.batch_code === "TOM-1")!.id!;
    const feeds = (await batchSchedule(db, owner, farmId, newBatch)).items.filter((i) => i.kind === "feed");
    expect(feeds[0]).toMatchObject({ appliedOn: today, taskExists: true });
    expect(feeds[0]!.plan).toMatchObject({ product: "NPK 15-15-15", amount: 3, unit: "kg" });
    expect(copy.rows.every((r) => !src.rows.some((s) => s.id === r.id || s.fertiliser_id === r.fertiliser_id))).toBe(true); // new ids throughout
    // A backup from before fertiliser records (version 1) still restores.
    const old = { ...backup, version: 1, tables: { ...backup.tables, fertilisers: undefined, fertiliser_applications: undefined, crop_feed_plan: backup.tables.crop_feed_plan.map((r: Record<string, unknown>) => ({ ...r, fertiliser_id: null, rate: null, rate_basis: null })) } };
    const r2 = await restoreFarm(db, owner, JSON.parse(JSON.stringify(old)), "Fert old copy");
    expect(await listFertilisers(db, owner, r2.farmId)).toEqual([]);
    expect((await getFeedPlan(db, r2.farmId, (await loadWorkbook(db, owner, r2.farmId)).refs.crops[0]!.id)).length).toBe(4);
  });
  it("deleting a farm takes its fertiliser records with it and leaves other farms alone", async () => {
    const backup = JSON.parse(JSON.stringify(await exportFarm(db, owner, farm)));
    const { farmId } = await restoreFarm(db, owner, backup, "Fert to delete");
    const before = (await applicationReport(db, owner, farm)).rows.length;
    await deleteFarm(db, owner, farmId, "Fert to delete");
    const left = await db.query<{ n: number }>(`SELECT (SELECT count(*) FROM fertilisers WHERE farm_id=$1)::int + (SELECT count(*) FROM fertiliser_applications WHERE farm_id=$1)::int AS n`, [farmId]);
    expect(left.rows[0]!.n).toBe(0);
    expect((await applicationReport(db, owner, farm)).rows.length).toBe(before);
  });
});
