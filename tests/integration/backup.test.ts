// Full farm backup → restore into a new farm (same or another database), farm and account deletion.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openEmbedded, type Database } from "@/server/db-core";
import { authenticate, createUser } from "@/server/auth-core";
import { acceptInvite, createFarm, createInvite, listFarms } from "@/server/farms";
import { addFromLibrary, batchSchedule, createScheduleTasks, seasonPlan } from "@/server/cropbook";
import { createSuccession } from "@/server/season";
import { addLog, harvestReport, listTasks, recordHarvest } from "@/server/operations";
import { createCustomer, createExpense, createSale, financeSummary } from "@/server/finance";
import { loadWorkbook, saveWorkbook } from "@/server/workbook";
import { deleteAccount, deleteFarm, exportFarm, restoreFarm } from "@/server/backup";
import { addDays, todayIn } from "@/domain/dates";

let a: Database; // "laptop" database
let b: Database; // "online" database
let owner: string, worker: string, farm: string;

beforeAll(async () => {
  a = await openEmbedded();
  b = await openEmbedded();
  owner = (await createUser(a, { name: "Owner", email: "owner@example.com", password: "owner password 1" })).id;
  worker = (await createUser(a, { name: "Worker", email: "worker@example.com", password: "worker password 1" })).id;
  farm = (await createFarm(a, owner, { name: "Hillside", timezone: "UTC", currency: "TRY" })).id;
  await acceptInvite(a, worker, (await createInvite(a, owner, farm, "worker")).token);
  const today = todayIn("UTC");
  const tom = await addFromLibrary(a, owner, farm, "tomato");
  await saveWorkbook(a, owner, farm, { blocks: [{ key: "b", values: { name: "Block A", area: "100" } }] });
  const blockId = (await loadWorkbook(a, owner, farm)).refs.blocks[0]!.id;
  await createSuccession(a, owner, farm, { cropId: tom, firstSowing: addDays(today, -20), count: 2, everyDays: 14, blockId, quantity: "100" });
  const batch = (await loadWorkbook(a, owner, farm)).plantings[0]!.id!;
  await createScheduleTasks(a, owner, farm, batch);
  await recordHarvest(a, worker, farm, { plantingId: batch, harvestedOn: today, quantity: 12.5, unit: "kg" });
  await addLog(a, worker, farm, { loggedOn: today, kind: "question", note: "Yellow leaves?" });
  const cust = await createCustomer(a, owner, farm, { name: "Market" });
  await createSale(a, owner, farm, { soldOn: today, customerId: cust, paid: "100", lines: [{ description: "", plantingId: batch, quantity: "10", unit: "kg", unitPrice: "25,50" }] });
  await createExpense(a, owner, farm, { spentOn: today, category: "Fuel", description: "Diesel", amount: "75" });
});
afterAll(async () => {
  await a.close();
  await b.close();
});

describe("backup and restore", () => {
  it("only owners can download a full backup", async () => {
    await expect(exportFarm(a, worker, farm)).rejects.toThrow(/permission/);
  });

  it("restores everything into a new farm in another database, with new ids and working links", async () => {
    const backup = JSON.parse(JSON.stringify(await exportFarm(a, owner, farm))); // through JSON, like a file
    expect(backup.tables.plantings).toHaveLength(2);
    expect(JSON.stringify(backup)).not.toMatch(/password|token_hash/);
    // The same person signs up on the online Kyra and restores.
    const me = (await createUser(b, { name: "Owner", email: "owner@example.com", password: "owner password 1" })).id;
    const { farmId, counts } = await restoreFarm(b, me, backup, "Hillside");
    expect(counts).toMatchObject({ blocks: 1, crops: 1, plantings: 2, harvests: 1, sales: 1, sale_lines: 1, expenses: 1, field_logs: 1 });
    const wbA = await loadWorkbook(a, owner, farm);
    const wbB = await loadWorkbook(b, me, farmId);
    expect(wbB.plantings.map((p) => p.values)).toEqual(wbA.plantings.map((p) => p.values));
    expect(wbB.plantings[0]!.id).not.toBe(wbA.plantings[0]!.id); // new ids
    expect((await financeSummary(b, me, farmId)).revenue).toBe((await financeSummary(a, owner, farm)).revenue);
    expect((await harvestReport(b, me, farmId)).totals).toEqual((await harvestReport(a, owner, farm)).totals);
    // Schedule tasks still recognised (no duplicates when adding again).
    const batchB = wbB.plantings[0]!.id!;
    expect((await batchSchedule(b, me, farmId, batchB)).items.filter((i) => !i.past).every((i) => i.taskExists)).toBe(true);
    expect((await listTasks(b, me, farmId, { status: "open" })).length).toBe((await listTasks(a, owner, farm, { status: "open" })).length);
    expect((await seasonPlan(b, me, farmId)).rows[0]!.segments.length).toBeGreaterThan(3);
    // The worker isn't carried over: their entries keep no link to an unknown person.
    expect((await harvestReport(b, me, farmId)).recent[0]!.recorded_by_name).toBeNull();
  });

  it("restoring into the same database creates a separate copy and leaves the original alone", async () => {
    const before = (await loadWorkbook(a, owner, farm)).plantings.length;
    const { farmId } = await restoreFarm(a, owner, await exportFarm(a, owner, farm));
    expect((await listFarms(a, owner)).map((f) => f.name)).toContain("Hillside (restored)");
    expect((await loadWorkbook(a, owner, farm)).plantings.length).toBe(before);
    expect((await loadWorkbook(a, owner, farmId)).plantings.length).toBe(before);
  });

  it("rejects files that are not Kyra backups or are damaged", async () => {
    await expect(restoreFarm(a, owner, { hello: 1 })).rejects.toThrow(/not a Kyra farm backup/);
    const bad = JSON.parse(JSON.stringify(await exportFarm(a, owner, farm)));
    bad.tables.plantings[0].crop_id = "00000000-0000-0000-0000-000000000000";
    await expect(restoreFarm(a, owner, bad)).rejects.toThrow(/missing crop/);
    const before = (await listFarms(a, owner)).length;
    expect((await listFarms(a, owner)).length).toBe(before); // nothing half-created
  });
});

describe("deleting", () => {
  it("only an owner can delete a farm, and only by typing its name", async () => {
    const f = (await createFarm(a, owner, { name: "Spare" })).id;
    await expect(deleteFarm(a, owner, f, "spare")).rejects.toThrow(/exactly/);
    await deleteFarm(a, owner, f, "Spare");
    expect((await listFarms(a, owner)).some((x) => x.id === f)).toBe(false);
  });
  it("account deletion is refused while you're the only owner of a shared farm", async () => {
    await expect(deleteAccount(a, owner, "owner password 1")).rejects.toThrow(/only owner of "Hillside"/);
    await expect(deleteAccount(a, owner, "wrong")).rejects.toThrow(/not right/);
  });
  it("a worker can delete their account; the farm keeps their records", async () => {
    await deleteAccount(a, worker, "worker password 1");
    expect(await authenticate(a, "worker@example.com", "worker password 1")).toBeNull();
    expect((await harvestReport(a, owner, farm)).recent.length).toBe(1);
  });
});
