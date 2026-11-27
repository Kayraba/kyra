// Integration tests against a real PostgreSQL engine (embedded, in memory).
// Test data here lives only in memory and is never shipped with the app.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openEmbedded, openPostgres, type Database } from "@/server/db-core";
import { authenticate, createSession, createUser, userForSession, type SessionUser } from "@/server/auth-core";
import { acceptInvite, assertCan, changeRole, createFarm, createInvite, listFarms, removeMember } from "@/server/farms";
import { loadWorkbook, saveWorkbook, type SaveRow } from "@/server/workbook";
import { createTasks, getBatch, harvestReport, listTasks, recordHarvest, saveStages, setTaskDone, todaySummary, addLog } from "@/server/operations";

let db: Database;
let alice: SessionUser; // farm owner
let bob: SessionUser; // another farmer with his own farm
let worker: SessionUser;
let farmA: string;
let farmB: string;

const row = (key: string, values: Record<string, string>, extra: Partial<SaveRow> = {}): SaveRow => ({ key, values, ...extra });

beforeAll(async () => {
  // In memory by default; set TEST_DATABASE_URL to run against a real PostgreSQL server (empty database).
  db = process.env.TEST_DATABASE_URL ? await openPostgres(process.env.TEST_DATABASE_URL) : await openEmbedded();
  alice = await createUser(db, { name: "Alice Owner", email: "Alice@Example.com", password: "correct horse battery" });
  bob = await createUser(db, { name: "Bob Other", email: "bob@example.com", password: "another long password" });
  worker = await createUser(db, { name: "Will Worker", email: "will@example.com", password: "worker password 123" });
  farmA = (await createFarm(db, alice.id, { name: "Hillside", timezone: "Europe/Istanbul" })).id;
  farmB = (await createFarm(db, bob.id, { name: "Bob's farm" })).id;
});
afterAll(async () => db.close());

describe("accounts", () => {
  it("a brand-new account has no farms, crops or batches", async () => {
    const fresh = await createUser(db, { name: "New Person", email: "new@example.com", password: "new person password" });
    expect(await listFarms(db, fresh.id)).toEqual([]);
    const f = await createFarm(db, fresh.id, { name: "Empty farm" });
    const wb = await loadWorkbook(db, fresh.id, f.id);
    expect(wb.crops).toEqual([]);
    expect(wb.plantings).toEqual([]);
    expect(wb.blocks).toEqual([]);
    const t = await todaySummary(db, fresh.id, f.id);
    expect(t.tasksDue).toEqual([]);
    expect(t.batches).toEqual([]);
    expect(t.checklist).toMatchObject({ farm: true, crops: false, batches: false });
  });

  it("signs in with the right password only, case-insensitive email", async () => {
    expect(await authenticate(db, "alice@example.com", "correct horse battery")).toMatchObject({ id: alice.id });
    expect(await authenticate(db, "alice@example.com", "wrong password!!")).toBeNull();
    expect(await authenticate(db, "nobody@example.com", "whatever password")).toBeNull();
  });

  it("rejects duplicate emails and short passwords", async () => {
    await expect(createUser(db, { name: "X", email: "ALICE@example.com", password: "long enough pw" })).rejects.toThrow(/already exists/);
    await expect(createUser(db, { name: "X", email: "x@example.com", password: "short" })).rejects.toThrow(/10 characters/);
  });

  it("sessions persist in the database (sign out and back in sees the same user)", async () => {
    const s1 = await createSession(db, alice.id);
    expect(await userForSession(db, s1.token)).toMatchObject({ id: alice.id });
    expect(await userForSession(db, "forged-token")).toBeNull();
  });
});

describe("workbook", () => {
  it("saves several crops and batches in one go, including batches referring to new crops", async () => {
    const res = await saveWorkbook(db, alice.id, farmA, {
      blocks: [row("b1", { name: "North field", area: "1.5", area_unit: "ha" }), row("b2", { name: "Greenhouse 2", kind: "greenhouse" })],
      crops: [
        row("c1", { name: "Tomato", variety: "Roma", days_to_harvest: "75", spacing_cm: "45", row_spacing_cm: "90", watering: "Drip 2x per week" }),
        row("c2", { name: "Hazelnut", days_to_harvest: "120" }),
      ],
      plantings: [
        row("p1", { batch_code: "TOM-01", crop: "Tomato — Roma", block: "North field", planted_on: "2026-03-01", quantity: "400", quantity_unit: "plants", status: "growing" }),
        row("p2", { batch_code: "TOM-02", crop: "tomato - roma", block: "Greenhouse 2", planted_on: "15/04/2026", spacing_cm: "35", watering: "Daily mist", notes: "Shade cloth", status: "growing" }),
      ],
    });
    expect(res).toMatchObject({ ok: true, counts: { crops: { created: 2 }, plantings: { created: 2 }, blocks: { created: 2 } } });
  });

  it("keeps two batches of the same crop fully independent", async () => {
    const wb = await loadWorkbook(db, alice.id, farmA);
    const t1 = wb.plantings.find((p) => p.values.batch_code === "TOM-01")!;
    const t2 = wb.plantings.find((p) => p.values.batch_code === "TOM-02")!;
    // TOM-01 left blanks → copied crop defaults. TOM-02 has its own values.
    expect(t1.values).toMatchObject({ crop: "Tomato — Roma", block: "North field", planted_on: "2026-03-01", spacing_cm: "45", row_spacing_cm: "90", watering: "Drip 2x per week" });
    expect(t2.values).toMatchObject({ crop: "Tomato — Roma", block: "Greenhouse 2", planted_on: "2026-04-15", spacing_cm: "35", row_spacing_cm: "90", watering: "Daily mist", notes: "Shade cloth" });

    // Edit only TOM-02; TOM-01 must not change.
    const r = await saveWorkbook(db, alice.id, farmA, {
      plantings: [{ key: t2.key, id: t2.id, revision: t2.revision, values: { ...t2.values, spacing_cm: "30", watering: "Every morning", notes: "Moved shade cloth" } }],
    });
    expect(r.ok).toBe(true);
    // Changing the crop's defaults must not rewrite existing batches either.
    const crop = wb.crops.find((c) => c.values.name === "Tomato")!;
    expect((await saveWorkbook(db, alice.id, farmA, { crops: [{ key: crop.key, id: crop.id, revision: crop.revision, values: { ...crop.values, spacing_cm: "60", watering: "Changed default" } }] })).ok).toBe(true);

    const after = await loadWorkbook(db, alice.id, farmA);
    const a1 = after.plantings.find((p) => p.values.batch_code === "TOM-01")!;
    const a2 = after.plantings.find((p) => p.values.batch_code === "TOM-02")!;
    expect(a1.values).toEqual(t1.values);
    expect(a2.values).toMatchObject({ planted_on: "2026-04-15", block: "Greenhouse 2", spacing_cm: "30", watering: "Every morning", notes: "Moved shade cloth" });
    expect(after.crops.find((c) => c.id === crop.id)!.values.spacing_cm).toBe("60");
  });

  it("saves nothing when any row has an error, and reports the exact cell", async () => {
    const before = await loadWorkbook(db, alice.id, farmA);
    const res = await saveWorkbook(db, alice.id, farmA, {
      crops: [row("good", { name: "Olive", variety: "Gemlik" })],
      plantings: [row("bad", { batch_code: "OLV-01", crop: "Olive — Unknown", planted_on: "2026-13-40" })],
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.errors["plantings:bad"]).toMatchObject({ crop: expect.stringMatching(/not on the list/), planted_on: expect.any(String) });
    const after = await loadWorkbook(db, alice.id, farmA);
    expect(after.crops.length).toBe(before.crops.length); // Olive was not saved either
  });

  it("rejects duplicates and stale edits instead of overwriting", async () => {
    const dup = await saveWorkbook(db, alice.id, farmA, { plantings: [row("d", { batch_code: "tom-01", crop: "Hazelnut" })] });
    expect(dup.ok).toBe(false);
    const wb = await loadWorkbook(db, alice.id, farmA);
    const b = wb.blocks[0]!;
    expect((await saveWorkbook(db, alice.id, farmA, { blocks: [{ ...b, values: { ...b.values, notes: "first" } }] })).ok).toBe(true);
    const stale = await saveWorkbook(db, alice.id, farmA, { blocks: [{ ...b, values: { ...b.values, notes: "second, stale" } }] });
    expect(stale.ok).toBe(false);
    if (!stale.ok) expect(Object.values(stale.errors)[0]!.name).toMatch(/Someone else changed/);
  });

  it("won't remove a crop that batches still use", async () => {
    const wb = await loadWorkbook(db, alice.id, farmA);
    const tom = wb.crops.find((c) => c.values.name === "Tomato")!;
    const r = await saveWorkbook(db, alice.id, farmA, { crops: [{ ...tom, archived: true }] });
    expect(r.ok).toBe(false);
  });
});

describe("farm isolation and roles", () => {
  it("another farmer cannot read or change this farm", async () => {
    await expect(loadWorkbook(db, bob.id, farmA)).rejects.toThrow(/not a member/);
    await expect(saveWorkbook(db, bob.id, farmA, { crops: [row("x", { name: "Sneaky" })] })).rejects.toThrow(/not a member/);
    await expect(todaySummary(db, bob.id, farmA)).rejects.toThrow();
    expect((await loadWorkbook(db, bob.id, farmB)).crops).toEqual([]);
  });

  it("cannot attach another farm's crop to a batch, even with a forged id", async () => {
    await saveWorkbook(db, bob.id, farmB, { crops: [row("c", { name: "Bob crop" })] });
    const bobCrop = (await loadWorkbook(db, bob.id, farmB)).refs.crops[0]!;
    // Name-based reference does not resolve across farms.
    const r = await saveWorkbook(db, alice.id, farmA, { plantings: [row("p", { batch_code: "X-1", crop: bobCrop.label })] });
    expect(r.ok).toBe(false);
    // Direct SQL with a cross-farm id is rejected by the composite foreign key.
    await expect(db.query(`INSERT INTO plantings (farm_id, crop_id, batch_code) VALUES ($1,$2,'forged')`, [farmA, bobCrop.id])).rejects.toThrow();
  });

  it("invites give the chosen role, and workers have limited rights", async () => {
    const inv = await createInvite(db, alice.id, farmA, "worker");
    expect(await acceptInvite(db, worker.id, inv.token)).toBe(farmA);
    await expect(acceptInvite(db, bob.id, inv.token)).rejects.toThrow(/expired|used/); // single use
    await expect(assertCan(db, worker.id, farmA, "records.edit")).rejects.toThrow(/permission/);
    await expect(saveWorkbook(db, worker.id, farmA, { crops: [row("w", { name: "Worker crop" })] })).rejects.toThrow(/permission/);
    await expect(createInvite(db, worker.id, farmA, "manager")).rejects.toThrow(/permission/);
    expect((await loadWorkbook(db, worker.id, farmA)).plantings.length).toBe(2);
  });

  it("a farm always keeps an owner", async () => {
    await expect(changeRole(db, alice.id, farmA, alice.id, "manager")).rejects.toThrow(/at least one owner/);
    await expect(removeMember(db, alice.id, farmA, alice.id)).rejects.toThrow(/last owner/);
  });
});

describe("stage guide, tasks, harvests and today", () => {
  it("shows the owner's own stage instructions for each batch's current stage", async () => {
    const wb = await loadWorkbook(db, alice.id, farmA);
    const tomId = wb.refs.crops.find((c) => c.label === "Tomato — Roma")!.id;
    await saveStages(db, alice.id, farmA, tomId, [
      { name: "Establishment", startsDay: 0, instructions: "Water in well", workerChecks: "Wilting plants", askOwnerWhen: "More than 5% wilting" },
      { name: "Flowering", startsDay: 40, instructions: "Reduce nitrogen", workerChecks: "Flower drop", askOwnerWhen: "Any yellow leaves" },
    ]);
    await expect(saveStages(db, worker.id, farmA, tomId, [])).rejects.toThrow(/permission/);
    const t = await todaySummary(db, alice.id, farmA);
    const tom1 = t.batches.find((b) => b.batch_code === "TOM-01")!;
    expect(tom1.hasGuide).toBe(true);
    expect(tom1.stage.current).not.toBeNull();
    expect(t.checklist.guide).toBe(true);
    const detail = await getBatch(db, alice.id, farmA, tom1.id);
    expect(detail.harvest).toMatchObject({ date: "2026-05-15", source: "crop" }); // 1 Mar + 75 days
  });

  it("workers complete only their own or unassigned tasks", async () => {
    const [mine] = await createTasks(db, alice.id, farmA, { title: "Check drip lines", dueOn: "2026-01-01", assignedTo: worker.id });
    const [other] = await createTasks(db, alice.id, farmA, { title: "Owner-only job", dueOn: "2026-01-01", assignedTo: alice.id });
    await setTaskDone(db, worker.id, farmA, mine!, true, "All fine");
    await expect(setTaskDone(db, worker.id, farmA, other!, true)).rejects.toThrow(/assigned to someone else/);
    await expect(createTasks(db, worker.id, farmA, { title: "x" })).rejects.toThrow(/permission/);
    const done = await listTasks(db, alice.id, farmA, { status: "done" });
    expect(done.find((t) => t.id === mine)).toMatchObject({ completion_note: "All fine", done_by_name: "Will Worker" });
  });

  it("repeating tasks create one task per date", async () => {
    const ids = await createTasks(db, alice.id, farmA, { title: "Irrigate block A", dueOn: "2026-06-01", repeatEveryDays: 7, repeatCount: 4 });
    expect(ids.length).toBe(4);
    const open = await listTasks(db, alice.id, farmA, { status: "open" });
    expect(open.filter((t) => t.title === "Irrigate block A").map((t) => t.due_on)).toEqual(["2026-06-01", "2026-06-08", "2026-06-15", "2026-06-22"]);
  });

  it("harvests are recorded once even if submitted twice, and totals never mix units", async () => {
    const t = await todaySummary(db, alice.id, farmA);
    const id = t.batches.find((b) => b.batch_code === "TOM-01")!.id;
    expect((await recordHarvest(db, worker.id, farmA, { plantingId: id, harvestedOn: "2026-05-20", quantity: "12.5", unit: "kg", idempotencyKey: "k1" })).created).toBe(true);
    expect((await recordHarvest(db, worker.id, farmA, { plantingId: id, harvestedOn: "2026-05-20", quantity: "12.5", unit: "kg", idempotencyKey: "k1" })).created).toBe(false);
    await recordHarvest(db, worker.id, farmA, { plantingId: id, harvestedOn: "2026-05-21", quantity: 7.5, unit: "kg" });
    await recordHarvest(db, worker.id, farmA, { plantingId: id, harvestedOn: "2026-05-21", quantity: 3, unit: "crates" });
    const rep = await harvestReport(db, alice.id, farmA);
    expect(rep.totals).toEqual([
      expect.objectContaining({ crop_name: "Tomato", unit: "crates", total: 3 }),
      expect.objectContaining({ crop_name: "Tomato", unit: "kg", total: 20, entries: 2 }),
    ]);
    await expect(recordHarvest(db, bob.id, farmA, { plantingId: id, harvestedOn: "2026-05-21", quantity: 1, unit: "kg" })).rejects.toThrow();
  });

  it("worker questions show up for the owner", async () => {
    await addLog(db, worker.id, farmA, { loggedOn: "2026-05-21", kind: "question", note: "Leaves curling on row 3 — spray?" });
    const t = await todaySummary(db, alice.id, farmA);
    expect(t.questions[0]).toMatchObject({ needs_owner: true, recorded_by_name: "Will Worker" });
  });
});
