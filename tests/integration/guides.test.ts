// The owner's growing guide: drafts, published versions, overrides, confirmed stages, and the
// version kept with each work record.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openEmbedded, openPostgres, type Database } from "@/server/db-core";
import { createUser } from "@/server/auth-core";
import { acceptInvite, createFarm, createInvite } from "@/server/farms";
import { loadWorkbook, saveWorkbook } from "@/server/workbook";
import { addFromLibrary, batchSchedule, createScheduleTasks } from "@/server/cropbook";
import { addLog, getBatch, listTasks, recordHarvest, setTaskDone, todaySummary } from "@/server/operations";
import { confirmStage, guideState, publishGuide, saveGuideDraft, withdrawConfirmation } from "@/server/guides";
import { fieldSnapshot } from "@/server/field";
import { exportFarm, restoreFarm } from "@/server/backup";
import { addDays, todayIn } from "@/domain/dates";

let db: Database;
let owner: string, manager: string, worker: string, farm: string, crop: string, a: string, b: string, blockB: string;
const today = todayIn("UTC");
const stage = (name: string, startsDay: number, instructions: string, extra: Record<string, string> = {}) => ({ name, startsDay, instructions, workerChecks: `Check ${name}`, askOwnerWhen: `Ask about ${name}`, ...extra });
const versionOf = async (table: string, col = "guide_version_id") => (await db.query<{ v: number | null }>(`SELECT g.version AS v FROM ${table} x LEFT JOIN guide_versions g ON g.id=x.${col} WHERE x.farm_id=$1 ORDER BY x.created_at`, [farm])).rows.map((r) => r.v);

beforeAll(async () => {
  db = process.env.TEST_DATABASE_URL ? await openPostgres(process.env.TEST_DATABASE_URL) : await openEmbedded();
  const u = async (e: string) => (await createUser(db, { name: e.split("@")[0]!, email: e, password: "a long password 1" })).id;
  owner = await u("own-g@example.com");
  manager = await u("man-g@example.com");
  worker = await u("wrk-g@example.com");
  farm = (await createFarm(db, owner, { name: "Guides", timezone: "UTC" })).id;
  for (const [id, role] of [[manager, "manager"], [worker, "worker"]] as const) await acceptInvite(db, id, (await createInvite(db, owner, farm, role)).token);
  const r = await saveWorkbook(db, owner, farm, {
    blocks: [{ key: "a", values: { name: "Block A" } }, { key: "b", values: { name: "Block B" } }],
    crops: [{ key: "c", values: { name: "Cocoa", days_to_harvest: "200" } }],
    plantings: [
      { key: "1", values: { batch_code: "COC-1", crop: "Cocoa", block: "Block A", planted_on: addDays(today, -20), status: "growing" } },
      { key: "2", values: { batch_code: "COC-2", crop: "Cocoa", block: "Block B", planted_on: addDays(today, -20), status: "growing" } },
    ],
  });
  expect(r.ok).toBe(true);
  const wb = await loadWorkbook(db, owner, farm);
  crop = wb.refs.crops[0]!.id;
  a = wb.plantings.find((p) => p.values.batch_code === "COC-1")!.id!;
  b = wb.plantings.find((p) => p.values.batch_code === "COC-2")!.id!;
  blockB = wb.refs.blocks.find((x) => x.label === "Block B")!.id;
});
afterAll(async () => db.close());

describe("drafting and publishing", () => {
  it("a draft is invisible to workers; only the owner publishes", async () => {
    await saveGuideDraft(db, manager, farm, { cropId: crop, scope: "crop" }, [stage("Establishment", 0, "Water twice a week."), stage("Growth", 30, "Weed the rows.")]);
    expect((await guideState(db, owner, farm, { cropId: crop, scope: "crop" })).draft).toMatchObject({ version: 1, status: "draft" });
    // Workers: no draft in what they can read, nothing on Today, nothing on the phone.
    expect((await guideState(db, worker, farm, { cropId: crop, scope: "crop" })).draft).toBeNull();
    expect((await todaySummary(db, worker, farm)).batches.every((x) => x.stage.current === null && !x.hasGuide)).toBe(true);
    expect(JSON.stringify(await fieldSnapshot(db, worker, farm))).not.toMatch(/Water twice a week/);
    await expect(saveGuideDraft(db, worker, farm, { cropId: crop, scope: "crop" }, [])).rejects.toThrow(/permission/);
    await expect(publishGuide(db, manager, farm, { cropId: crop, scope: "crop" })).rejects.toThrow(/Only the owner publishes/);
    const pub = await publishGuide(db, owner, farm, { cropId: crop, scope: "crop" });
    expect(pub.ok && pub.value.version).toBe(1);
    const t = await todaySummary(db, worker, farm);
    expect(t.batches.find((x) => x.batch_code === "COC-1")).toMatchObject({ guide: { version: 1, scope: "crop", reviewed: true } });
    expect(t.batches[0]!.stage.current).toMatchObject({ name: "Establishment", instructions: "Water twice a week." });
    await expect(publishGuide(db, owner, farm, { cropId: crop, scope: "crop" })).rejects.toThrow(/no draft/);
  });

  it("work records keep the version that was in force — even after the guide changes", async () => {
    await addLog(db, worker, farm, { loggedOn: today, kind: "observation", note: "Checked establishment", plantingId: a });
    await recordHarvest(db, worker, farm, { plantingId: a, harvestedOn: today, quantity: 3, unit: "kg" });
    // Version 2: reworded, with where the advice comes from.
    const v1 = (await guideState(db, owner, farm, { cropId: crop, scope: "crop" })).published!;
    await saveGuideDraft(db, owner, farm, { cropId: crop, scope: "crop" }, [
      { ...v1.stages[0]!, instructions: "Water three times a week in the dry season.", source: "tested_here", sourceNote: "Block A, 2025" },
      { ...v1.stages[1]!, source: "testing" },
    ], "Dry-season watering");
    const before = await todaySummary(db, worker, farm);
    expect(before.batches[0]!.stage.current!.instructions).toBe("Water twice a week."); // still v1 while v2 is a draft
    const pub = await publishGuide(db, owner, farm, { cropId: crop, scope: "crop" });
    expect(pub.ok && pub.value.version).toBe(2);
    await addLog(db, worker, farm, { loggedOn: today, kind: "observation", note: "Checked again", plantingId: a });
    expect(await versionOf("field_logs")).toEqual([1, 2]); // the old record still points at version 1
    expect(await versionOf("harvests")).toEqual([1]);
    const s = await guideState(db, worker, farm, { cropId: crop, scope: "crop" });
    expect(s.history.map((v) => [v.version, v.stages[0]!.instructions])).toEqual([[2, "Water three times a week in the dry season."], [1, "Water twice a week."]]);
    expect(s.published!.stages[0]).toMatchObject({ source: "tested_here", sourceNote: "Block A, 2025" });
    await expect(saveGuideDraft(db, owner, farm, { cropId: crop, scope: "crop" }, [stage("X", 0, "y", { source: "made-up" })])).rejects.toThrow(/unknown kind of source/);
  });

  it("stages keep their identity across versions, so tasks made from them follow a changed day", async () => {
    await createScheduleTasks(db, owner, farm, a, ["stage"]);
    const growth = (await listTasks(db, owner, farm, { status: "open" })).find((t) => t.title === "COC-1: New stage: Growth")!;
    expect(growth.due_on).toBe(addDays(today, 10));
    const cur = (await guideState(db, owner, farm, { cropId: crop, scope: "crop" })).published!;
    await saveGuideDraft(db, owner, farm, { cropId: crop, scope: "crop" }, [cur.stages[0]!, { ...cur.stages[1]!, startsDay: 35 }]);
    const first = await publishGuide(db, owner, farm, { cropId: crop, scope: "crop" });
    if (first.ok) throw new Error("expected a preview: a crew task moves");
    expect(first.preview.batches.find((x) => x.code === "COC-1")!.move).toEqual([expect.objectContaining({ taskId: growth.id, to: addDays(today, 15) })]);
    expect((await guideState(db, owner, farm, { cropId: crop, scope: "crop" })).published!.version).toBe(2); // not published yet
    expect((await publishGuide(db, owner, farm, { cropId: crop, scope: "crop" }, { token: first.preview.token })).ok).toBe(true);
    expect((await listTasks(db, owner, farm)).find((t) => t.id === growth.id)!.due_on).toBe(addDays(today, 15));
  });
});

describe("overrides and confirmed stages", () => {
  it("a published block or batch override applies only there, and says so", async () => {
    await saveGuideDraft(db, owner, farm, { cropId: crop, scope: "block", blockId: blockB }, [stage("Establishment (shade)", 0, "Keep the shade nets on.")]);
    expect((await getBatch(db, worker, farm, b)).guide).toMatchObject({ scope: "crop", version: 3 }); // draft override: not in force
    await publishGuide(db, owner, farm, { cropId: crop, scope: "block", blockId: blockB });
    expect((await getBatch(db, worker, farm, b)).guide).toMatchObject({ scope: "block", version: 1 });
    expect((await getBatch(db, worker, farm, b)).stage.current!.instructions).toBe("Keep the shade nets on.");
    expect((await getBatch(db, worker, farm, a)).guide).toMatchObject({ scope: "crop", version: 3 }); // the other batch is unchanged
    expect((await batchSchedule(db, owner, farm, b)).items.some((i) => i.details?.includes("Stage: Establishment (shade)"))).toBe(true);
    // A batch's own override beats its block's.
    await saveGuideDraft(db, owner, farm, { cropId: crop, scope: "batch", plantingId: b }, [stage("Trial rows", 0, "Mulch every second row.", { source: "testing" })]);
    await publishGuide(db, owner, farm, { cropId: crop, scope: "batch", plantingId: b });
    expect((await getBatch(db, worker, farm, b)).guide).toMatchObject({ scope: "batch", version: 1 });
    await addLog(db, worker, farm, { loggedOn: today, kind: "observation", note: "Mulched", plantingId: b });
    const row = (await db.query<{ scope: string; version: number }>(`SELECT g.scope, g.version FROM field_logs l JOIN guide_versions g ON g.id=l.guide_version_id WHERE l.farm_id=$1 AND l.note='Mulched'`, [farm])).rows[0];
    expect(row).toEqual({ scope: "batch", version: 1 });
    await expect(saveGuideDraft(db, owner, farm, { cropId: crop, scope: "batch", plantingId: "00000000-0000-4000-8000-000000000000" }, [])).rejects.toThrow(/not a batch of this crop/);
  });

  it("the calendar gives an estimate; the owner or a manager confirms what they saw", async () => {
    const before = await getBatch(db, worker, farm, a);
    expect(before.stage).toMatchObject({ confirmed: null });
    expect(before.stage.current!.name).toBe("Establishment"); // day 20: estimate
    const growth = before.stages.find((s) => s.name === "Growth")!;
    await expect(confirmStage(db, worker, farm, { plantingId: a, stageId: growth.id, observation: "x" })).rejects.toThrow(/permission/);
    await expect(confirmStage(db, manager, farm, { plantingId: a, stageId: growth.id, observation: " " })).rejects.toThrow(/what you saw/);
    await expect(confirmStage(db, manager, farm, { plantingId: a, stageId: "nope", observation: "x" })).rejects.toThrow(/stage from the guide/);
    await confirmStage(db, manager, farm, { plantingId: a, stageId: growth.id, observation: "New flush on most trees, ahead of the calendar." });
    const after = await getBatch(db, worker, farm, a);
    expect(after.stage.current!.name).toBe("Growth");
    expect(after.stage.estimated!.name).toBe("Establishment"); // the estimate is still shown as an estimate
    expect(after.stage.confirmed).toMatchObject({ stage_name: "Growth", confirmed_by_name: "man-g", confirmed_on: today, observation: "New flush on most trees, ahead of the calendar.", guide_version: 3 });
    const t = (await todaySummary(db, worker, farm)).batches.find((x) => x.id === a)!;
    expect(t.stage.current!.name).toBe("Growth");
    expect((await fieldSnapshot(db, worker, farm)).batches.find((x) => x.id === a)!.stage).toMatchObject({ name: "Growth", confirmed: true });
    await withdrawConfirmation(db, owner, farm, a);
    expect((await getBatch(db, worker, farm, a)).stage).toMatchObject({ confirmed: null });
    expect((await db.query(`SELECT 1 FROM stage_confirmations WHERE farm_id=$1`, [farm])).rows).toHaveLength(1); // kept in the history
  });

  it("ticking off a task keeps the guide version too", async () => {
    const t = (await listTasks(db, owner, farm, { status: "open" })).find((x) => x.title === "COC-1: New stage: Growth")!;
    await setTaskDone(db, worker, farm, t.id, true);
    const v = await db.query<{ version: number }>(`SELECT g.version FROM tasks t JOIN guide_versions g ON g.id=t.done_guide_version_id WHERE t.id=$1`, [t.id]);
    expect(v.rows[0]!.version).toBe(3);
  });
});

describe("existing guides and the crop library", () => {
  it("a library guide is a starting point marked as not reviewed until the owner publishes", async () => {
    const tom = await addFromLibrary(db, owner, farm, "tomato");
    const s = await guideState(db, owner, farm, { cropId: tom, scope: "crop" });
    expect(s.published).toMatchObject({ version: 1, reviewed: false });
    await saveGuideDraft(db, owner, farm, { cropId: tom, scope: "crop" }, s.published!.stages);
    await publishGuide(db, owner, farm, { cropId: tom, scope: "crop" });
    expect((await guideState(db, owner, farm, { cropId: tom, scope: "crop" })).published).toMatchObject({ version: 2, reviewed: true });
  });

  it("a backup carries versions, overrides and the version on each record into the restored farm", async () => {
    const { farmId } = await restoreFarm(db, owner, JSON.parse(JSON.stringify(await exportFarm(db, owner, farm))), "Guides copy");
    const wb = await loadWorkbook(db, owner, farmId);
    const nb = wb.plantings.find((p) => p.values.batch_code === "COC-2")!.id!;
    const na = wb.plantings.find((p) => p.values.batch_code === "COC-1")!.id!;
    expect((await getBatch(db, owner, farmId, nb)).guide).toMatchObject({ scope: "batch", version: 1 });
    expect((await getBatch(db, owner, farmId, na)).stage.current!.name).toBe("Establishment");
    const logs = await db.query<{ v: number | null }>(`SELECT g.version AS v FROM field_logs l LEFT JOIN guide_versions g ON g.id=l.guide_version_id AND g.farm_id=l.farm_id WHERE l.farm_id=$1 AND l.planting_id=$2 ORDER BY l.created_at`, [farmId, na]);
    expect(logs.rows.map((r) => r.v)).toEqual([1, 2]);
    // Stage tasks still line up with the restored guide (no duplicates when generating again).
    expect((await createScheduleTasks(db, owner, farmId, na, ["stage"])).created).toBe(0);
  });
});
