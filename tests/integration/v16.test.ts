// Kyra 1.6: time estimates and the week board, seed lots and their ledger, titled notes with a photo,
// beds, the crop map score and the placement helper, the climate record, and the larger library.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openEmbedded, openPostgres, type Database } from "@/server/db-core";
import { createUser } from "@/server/auth-core";
import { acceptInvite, createFarm, createInvite, updateFarmOptions } from "@/server/farms";
import { saveWorkbook, loadWorkbook } from "@/server/workbook";
import { addFromLibrary, createScheduleTasks, seasonPlan } from "@/server/cropbook";
import { createSuccession } from "@/server/season";
import { addLog, createTasks, getLogPhoto, listLogs, listTasks, setTaskDone, setTaskEstimate } from "@/server/operations";
import { addSeedLot, adjustSeedLot, archiveSeedLot, seedInventory } from "@/server/seeds";
import { applyPlacements, cropMap, placePlanting, previewOptimise, setBlockBeds } from "@/server/cropmap";
import { getClimate, maturityTable, refreshClimate } from "@/server/climate";
import { exportFarm, restoreFarm } from "@/server/backup";
import { LIBRARY } from "@/domain/library";
import { addDays, todayIn } from "@/domain/dates";

let db: Database;
let owner: string, worker: string, stranger: string, farm: string;
let tomato: string, lettuce: string, blockA: string, blockB: string;
const today = todayIn("Europe/Istanbul");
const year = Number(today.slice(0, 4));

beforeAll(async () => {
  db = process.env.TEST_DATABASE_URL ? await openPostgres(process.env.TEST_DATABASE_URL) : await openEmbedded();
  const u = async (e: string) => (await createUser(db, { name: e.split("@")[0]!, email: e, password: "a long password 1" })).id;
  owner = await u("own16@example.com");
  worker = await u("wrk16@example.com");
  stranger = await u("str16@example.com");
  farm = (await createFarm(db, owner, { name: "V16", timezone: "Europe/Istanbul", currency: "EUR" })).id;
  await acceptInvite(db, worker, (await createInvite(db, owner, farm, "worker")).token);
  tomato = await addFromLibrary(db, owner, farm, "tomato");
  lettuce = await addFromLibrary(db, owner, farm, "lettuce");
  await saveWorkbook(db, owner, farm, { blocks: [{ key: "a", values: { name: "Block A", kind: "field" } }, { key: "b", values: { name: "Block B", kind: "field" } }] });
  const refs = (await loadWorkbook(db, owner, farm)).refs;
  blockA = refs.blocks.find((b: { label: string }) => b.label === "Block A")!.id;
  blockB = refs.blocks.find((b: { label: string }) => b.label === "Block B")!.id;
});
afterAll(async () => db.close());

describe("the larger crop library", () => {
  it("has unique keys, a family, a feeder class and a season for every crop, and stages in order", () => {
    expect(LIBRARY.length).toBeGreaterThanOrEqual(23);
    expect(new Set(LIBRARY.map((c) => c.key)).size).toBe(LIBRARY.length);
    for (const c of LIBRARY) {
      expect(c.family, c.key).toMatch(/aceae$/);
      expect(["light", "medium", "heavy"], c.key).toContain(c.profile.demand);
      expect(["warm", "cool"], c.key).toContain(c.profile.season);
      expect(c.stages[0]!.startsDay, c.key).toBe(0);
      expect(c.stages.map((s) => s.startsDay), c.key).toEqual([...c.stages.map((s) => s.startsDay)].sort((a, b) => a - b));
      expect(c.stages.some((s) => s.startsDay === c.daysToHarvest), c.key).toBe(true);
      if (c.nurseryDays) expect(c.stages.some((s) => s.startsDay === c.nurseryDays), c.key).toBe(true);
      // Never an amount or a product: every feeding step defers to the soil test or the label.
      for (const f of c.feeding) expect(`${f.feed} ${f.how}`, c.key).not.toMatch(/\d+(\.\d+)?\s?(kg|g|ml|l|L|t)\b/);
    }
  });
  it("a new crop goes onto the farm like the old ones", async () => {
    const id = await addFromLibrary(db, owner, farm, "carrot");
    const row = await db.query<{ family: string; nursery_days: number | null; profile: { art: string; demand: string } }>(`SELECT family, nursery_days, profile FROM crops WHERE id=$1`, [id]);
    expect(row.rows[0]).toMatchObject({ family: "Apiaceae", profile: { art: "carrot", demand: "light" } });
  });
});

describe("time estimates", () => {
  it("are saved with a task, changed by managers only, and cleared with an empty value", async () => {
    const [id] = await createTasks(db, owner, farm, { title: "Weed bed 3", dueOn: today, estimateMinutes: "45" });
    const row = async () => (await listTasks(db, owner, farm, { from: today, to: today })).find((t) => t.id === id)!;
    expect((await row()).estimate_minutes).toBe(45);
    await expect(setTaskEstimate(db, worker, farm, id!, 30)).rejects.toThrow(/permission/);
    await setTaskEstimate(db, owner, farm, id!, "90");
    expect((await row()).estimate_minutes).toBe(90);
    await setTaskEstimate(db, owner, farm, id!, "");
    expect((await row()).estimate_minutes).toBeNull();
    await expect(setTaskEstimate(db, owner, farm, id!, "0")).rejects.toThrow(/1 minute to 100 hours/);
    await expect(createTasks(db, owner, farm, { title: "x", estimateMinutes: "abc" })).rejects.toThrow(/1 minute/);
  });
  it("tasks can be listed for a range of days, done and open together", async () => {
    await createTasks(db, owner, farm, { title: "Next week job", dueOn: addDays(today, 9) });
    const week = await listTasks(db, owner, farm, { from: today, to: addDays(today, 6) });
    expect(week.map((t) => t.title)).toContain("Weed bed 3");
    expect(week.map((t) => t.title)).not.toContain("Next week job");
  });
});

describe("seed inventory", () => {
  let lotSoon: string, lotLate: string;
  it("a lot starts with what was received; only editors can add", async () => {
    await expect(addSeedLot(db, worker, farm, { cropId: tomato, quantity: "100" })).rejects.toThrow(/permission/);
    await expect(addSeedLot(db, stranger, farm, { cropId: tomato, quantity: "100" })).rejects.toThrow();
    await expect(addSeedLot(db, owner, farm, { cropId: tomato, quantity: "-5" })).rejects.toThrow(/less than 0/);
    await expect(addSeedLot(db, owner, farm, { cropId: tomato, purchasedOn: "2026-05-01", expiresOn: "2026-01-01" })).rejects.toThrow(/before the purchase/);
    lotLate = await addSeedLot(db, owner, farm, { cropId: tomato, supplier: "Seed Co", lotNumber: "L-2", quantity: "1 000", purchasedOn: addDays(today, -10), expiresOn: addDays(today, 700), organic: true });
    lotSoon = await addSeedLot(db, owner, farm, { cropId: tomato, supplier: "Seed Co", lotNumber: "L-1", quantity: "60", purchasedOn: addDays(today, -300), expiresOn: addDays(today, 60) });
    const inv = await seedInventory(db, worker, farm);
    expect(inv).toMatchObject({ cultivars: 1, expiring: 1, expired: 0 });
    expect(inv.lots.map((l) => [l.lot_number, l.balance, l.state])).toEqual([["L-1", 60, "expiring"], ["L-2", 1000, "ok"]]);
    expect(inv.lots[1]!.movements).toMatchObject([{ kind: "purchase", change: 1000, balance: 1000, auto: false }]);
  });
  it("adjustments are a ledger: the balance is the sum and can't go below zero", async () => {
    expect(await adjustSeedLot(db, owner, farm, lotLate, { kind: "purchase", change: "-500" })).toEqual({ balance: 1500 }); // received is always +
    expect(await adjustSeedLot(db, owner, farm, lotLate, { kind: "seeding", change: "200" })).toEqual({ balance: 1300 }); // used is always −
    expect(await adjustSeedLot(db, owner, farm, lotLate, { kind: "adjustment", change: "-300", note: "Recount" })).toEqual({ balance: 1000 });
    await expect(adjustSeedLot(db, owner, farm, lotLate, { kind: "seeding", change: "5000" })).rejects.toThrow(/only has 1000 left/);
    await expect(adjustSeedLot(db, owner, farm, lotLate, { kind: "adjustment", change: "0" })).rejects.toThrow(/other than 0/);
    await expect(adjustSeedLot(db, worker, farm, lotLate, { kind: "purchase", change: "1" })).rejects.toThrow(/permission/);
    const l = (await seedInventory(db, owner, farm)).lots.find((x) => x.id === lotLate)!;
    expect(l.movements.map((m) => m.change)).toEqual([-300, -200, 500, 1000]); // newest first
    expect(l.movements[0]).toMatchObject({ balance: 1000, note: "Recount" });
  });
  it("ticking a batch's sowing task takes the seeds from the lot that expires first; reopening puts them back", async () => {
    const made = await createSuccession(db, owner, farm, { cropId: tomato, firstSowing: addDays(today, 3), count: 1, everyDays: 0, quantity: "100", blockId: blockA });
    const batch = (await seasonPlan(db, owner, farm)).rows.find((r) => r.code === made.codes[0])!;
    await createScheduleTasks(db, owner, farm, batch.id);
    const sow = (await db.query<{ id: string }>(`SELECT id FROM tasks WHERE farm_id=$1 AND source_key=$2`, [farm, `sched:${batch.id}:ms:sow`])).rows[0]!.id;
    const germ = (await db.query<{ g: number }>(`SELECT germination_pct AS g FROM crops WHERE id=$1`, [tomato])).rows[0]!.g;
    const need = Math.ceil(100 / (germ / 100));
    expect(need).toBeGreaterThan(60);
    const r = await setTaskDone(db, worker, farm, sow, true);
    expect(r.seeds).toEqual({ used: need, short: 0 });
    const bal = async () => Object.fromEntries((await seedInventory(db, owner, farm)).lots.map((l) => [l.lot_number, l.balance]));
    expect(await bal()).toEqual({ "L-1": 0, "L-2": 1000 - (need - 60) });
    const auto = (await seedInventory(db, owner, farm)).lots.find((l) => l.id === lotSoon)!.movements[0]!;
    expect(auto).toMatchObject({ kind: "seeding", change: -60, auto: true, batch_code: made.codes[0] });
    // Ticking again (a second device, a retry) takes nothing more.
    await setTaskDone(db, worker, farm, sow, true);
    expect(await bal()).toEqual({ "L-1": 0, "L-2": 1000 - (need - 60) });
    await setTaskDone(db, worker, farm, sow, false);
    expect(await bal()).toEqual({ "L-1": 60, "L-2": 1000 });
  });
  it("other tasks, batches without a plant count and crops without lots leave stock alone", async () => {
    const [plain] = await createTasks(db, owner, farm, { title: "Sow something", dueOn: today });
    expect((await setTaskDone(db, owner, farm, plain!, true)).seeds).toBeNull();
    const made = await createSuccession(db, owner, farm, { cropId: lettuce, firstSowing: addDays(today, 5), count: 1, everyDays: 0, quantity: "50" });
    const batch = (await seasonPlan(db, owner, farm)).rows.find((r) => r.code === made.codes[0])!;
    await createScheduleTasks(db, owner, farm, batch.id);
    const sow = (await db.query<{ id: string }>(`SELECT id FROM tasks WHERE farm_id=$1 AND source_key=$2`, [farm, `sched:${batch.id}:ms:sow`])).rows[0]!.id;
    expect((await setTaskDone(db, owner, farm, sow, true)).seeds).toBeNull(); // no lettuce lot
    await setTaskDone(db, owner, farm, sow, false);
    const small = await addSeedLot(db, owner, farm, { cropId: lettuce, quantity: "10", lotNumber: "LET" });
    expect((await setTaskDone(db, owner, farm, sow, true)).seeds).toMatchObject({ used: 10, short: expect.any(Number) });
    expect((await seedInventory(db, owner, farm)).lots.find((l) => l.id === small)!.state).toBe("empty");
  });
  it("a removed lot leaves the inventory", async () => {
    const id = await addSeedLot(db, owner, farm, { cropId: lettuce, quantity: "5", lotNumber: "GONE" });
    await expect(archiveSeedLot(db, worker, farm, id)).rejects.toThrow(/permission/);
    await archiveSeedLot(db, owner, farm, id);
    expect((await seedInventory(db, owner, farm)).lots.some((l) => l.id === id)).toBe(false);
    await expect(adjustSeedLot(db, owner, farm, id, { kind: "purchase", change: "1" })).rejects.toThrow(/not found/);
  });
});

describe("field log: titles, photos, search", () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...Array.from({ length: 2000 }, (_, i) => i % 251)]);
  it("keeps a title and a photo, and files a batch note under the batch's block", async () => {
    const batch = (await seasonPlan(db, owner, farm)).rows.find((r) => r.label === "Tomato")!;
    await addLog(db, worker, farm, { loggedOn: today, kind: "problem", title: "Late blight starting", note: "Lower leaves, third row.", plantingId: batch.id, photo: { bytes: jpeg, mime: "image/jpeg" } });
    await addLog(db, worker, farm, { loggedOn: today, kind: "watering", note: "Watered everything", blockId: blockB });
    const all = await listLogs(db, owner, farm);
    const blight = all.find((l) => l.title === "Late blight starting")!;
    expect(blight).toMatchObject({ has_photo: true, block_name: "Block A", crop_name: "Tomato", art: "tomato" });
    const photo = await getLogPhoto(db, worker, farm, blight.id);
    expect(photo.mime).toBe("image/jpeg");
    expect(Array.from(photo.bytes.slice(0, 4))).toEqual([0xff, 0xd8, 0xff, 0xe0]);
    expect(photo.bytes.byteLength).toBe(jpeg.byteLength);
    await expect(getLogPhoto(db, stranger, farm, blight.id)).rejects.toThrow();
    const plain = all.find((l) => l.note === "Watered everything")!;
    await expect(getLogPhoto(db, owner, farm, plain.id)).rejects.toThrow();
  });
  it("refuses photos that are too large or not an image", async () => {
    await expect(addLog(db, worker, farm, { loggedOn: today, kind: "observation", note: "x", photo: { bytes: new Uint8Array(1_500_000), mime: "image/jpeg" } })).rejects.toThrow(/too large/);
    await expect(addLog(db, worker, farm, { loggedOn: today, kind: "observation", note: "x", photo: { bytes: jpeg, mime: "image/svg+xml" } })).rejects.toThrow(/JPEG, PNG or WebP/);
  });
  it("searches titles, notes, crops and blocks, and filters by type and block", async () => {
    const find = async (o: Parameters<typeof listLogs>[3]) => (await listLogs(db, owner, farm, o)).map((l) => l.title ?? l.note);
    expect(await find({ search: "BLIGHT" })).toEqual(["Late blight starting"]);
    expect(await find({ search: "tomato" })).toEqual(["Late blight starting"]);
    expect(await find({ search: "block b" })).toEqual(["Watered everything"]);
    expect(await find({ kind: "watering" })).toEqual(["Watered everything"]);
    expect(await find({ blockId: blockA })).toEqual(["Late blight starting"]);
    expect(await find({ search: "nothing like this" })).toEqual([]);
    expect(await find({ search: "100%_" })).toEqual([]); // no wildcards
  });
});

// The crop map shows one year. Late in the year the tomato batch (sown in a few days, planted after
// its nursery weeks) goes in the ground next year, so the map tests look at that year.
let mapYear = year;
describe("beds and the crop map", () => {
  beforeAll(async () => {
    for (const y of [year, year + 1]) {
      const m = await cropMap(db, owner, farm, y);
      if ([...m.unplaced, ...m.placed].some((p) => p.cropLabel === "Tomato")) {
        mapYear = y;
        break;
      }
    }
  });
  it("blocks are divided into beds by editors only", async () => {
    await expect(setBlockBeds(db, worker, farm, blockA, "4")).rejects.toThrow(/permission/);
    await expect(setBlockBeds(db, owner, farm, blockA, "2.5")).rejects.toThrow(/whole number/);
    await setBlockBeds(db, owner, farm, blockA, "3");
    const m = await cropMap(db, worker, farm, mapYear);
    expect(m.blocks.find((b) => b.id === blockA)).toMatchObject({ beds: 3 });
    expect(m.canEdit).toBe(false);
    expect(m.placed).toEqual([]);
  });
  it("a planting is placed on beds that exist; moving block clears its beds", async () => {
    const m = await cropMap(db, owner, farm, mapYear);
    const t = m.unplaced.find((p) => p.cropLabel === "Tomato" && p.blockId === blockA)!;
    await expect(placePlanting(db, owner, farm, t.id, { blockId: blockA, bedFrom: "3", bedSpan: "2" })).rejects.toThrow(/has 3 beds — beds 3–4 don't fit/);
    await expect(placePlanting(db, owner, farm, t.id, { blockId: blockB, bedFrom: "1", bedSpan: "1" })).rejects.toThrow(/not divided into beds/);
    await expect(placePlanting(db, worker, farm, t.id, { blockId: blockA, bedFrom: "1", bedSpan: "1" })).rejects.toThrow(/permission/);
    await placePlanting(db, owner, farm, t.id, { blockId: blockA, bedFrom: "2", bedSpan: "2" });
    const after = (await cropMap(db, owner, farm, mapYear)).placed.find((p) => p.id === t.id)!;
    expect(after).toMatchObject({ blockId: blockA, bedFrom: 2, bedSpan: 2 });
    // Fewer beds than it sits on: it comes off the map.
    await setBlockBeds(db, owner, farm, blockA, "2");
    expect((await cropMap(db, owner, farm, mapYear)).placed).toEqual([]);
    await setBlockBeds(db, owner, farm, blockA, "3");
    await placePlanting(db, owner, farm, t.id, { blockId: blockA, bedFrom: "1", bedSpan: "1" });
    // Changing the block anywhere else (workbook, batch editor, block finder) leaves the old bed behind.
    await db.query(`UPDATE plantings SET block_id=$2 WHERE id=$1`, [t.id, blockB]);
    const row = await db.query<{ block_id: string; bed_from: number | null }>(`SELECT block_id, bed_from FROM plantings WHERE id=$1`, [t.id]);
    expect(row.rows[0]).toEqual({ block_id: blockB, bed_from: null });
    await db.query(`UPDATE plantings SET block_id=$2 WHERE id=$1`, [t.id, blockA]);
    await placePlanting(db, owner, farm, t.id, { blockId: blockA, bedFrom: "1", bedSpan: "1" });
    await placePlanting(db, owner, farm, t.id, { blockId: "", bedFrom: "", bedSpan: "", keepBlock: true });
    expect((await db.query<{ block_id: string; bed_from: number | null }>(`SELECT block_id, bed_from FROM plantings WHERE id=$1`, [t.id])).rows[0]).toEqual({ block_id: blockA, bed_from: null });
  });
  it("the helper previews without saving, then applies; a stale suggestion is refused", async () => {
    await updateFarmOptions(db, owner, farm, { rotationYears: "1" });
    const before = await cropMap(db, owner, farm, mapYear);
    const waiting = before.unplaced.filter((p) => p.start).length;
    expect(waiting).toBeGreaterThan(0);
    await expect(previewOptimise(db, worker, farm, mapYear)).rejects.toThrow(/permission/);
    const pv = await previewOptimise(db, owner, farm, mapYear);
    expect(pv.placements.length).toBeGreaterThan(0);
    expect(pv.placements.length + pv.unplaced.length).toBe(waiting);
    expect((await cropMap(db, owner, farm, mapYear)).placed).toEqual([]); // nothing saved yet
    const plain = pv.placements.map((p) => ({ id: p.id, blockId: p.blockId, bedFrom: p.bedFrom }));
    await expect(applyPlacements(db, worker, farm, mapYear, plain)).rejects.toThrow(/permission/);
    expect(await applyPlacements(db, owner, farm, mapYear, plain)).toBe(plain.length);
    const after = await cropMap(db, owner, farm, mapYear);
    expect(after.placed.length).toBe(plain.length);
    expect(after.score.overlap.value).toBe(1);
    expect(after.score.placement.placed).toBe(plain.length);
    // The same suggestion again: those plantings now have beds.
    await expect(applyPlacements(db, owner, farm, mapYear, plain)).rejects.toThrow(/Run it again/);
    await expect(applyPlacements(db, owner, farm, mapYear, [{ id: plain[0]!.id, blockId: blockA, bedFrom: 99 }])).rejects.toThrow(/Run it again/);
  });
  it("a batch placed in a new block takes its open schedule tasks with it", async () => {
    const made = await createSuccession(db, owner, farm, { cropId: lettuce, firstSowing: addDays(today, 20), count: 1, everyDays: 0, quantity: "20" });
    const batch = (await seasonPlan(db, owner, farm)).rows.find((r) => r.code === made.codes[0])!;
    await createScheduleTasks(db, owner, farm, batch.id);
    await setBlockBeds(db, owner, farm, blockB, "2");
    await placePlanting(db, owner, farm, batch.id, { blockId: blockB, bedFrom: "2", bedSpan: "1" });
    const t = await db.query<{ block_id: string | null }>(`SELECT DISTINCT block_id FROM tasks WHERE farm_id=$1 AND planting_id=$2 AND status='open' AND source_key IS NOT NULL`, [farm, batch.id]);
    expect(t.rows).toEqual([{ block_id: blockB }]);
  });
});

describe("climate record", () => {
  const archive = (y: number) => {
    const time: string[] = [], lo: number[] = [], hi: number[] = [], mean: number[] = [];
    for (let d = new Date(Date.UTC(y, 0, 1)); d.getUTCFullYear() === y; d = new Date(d.getTime() + 86_400_000)) {
      const doy = (d.getTime() - Date.UTC(y, 0, 1)) / 86_400_000;
      const m = 12 - 10 * Math.cos(((doy - 15) / 365) * 2 * Math.PI);
      time.push(d.toISOString().slice(0, 10)); mean.push(m); lo.push(m - 5); hi.push(m + 5);
    }
    return { daily: { time, temperature_2m_min: lo, temperature_2m_max: hi, temperature_2m_mean: mean } };
  };
  let calls = 0;
  const fetchImpl = (async (url: string | URL | Request) => {
    calls++;
    const y = Number(new URL(String(url)).searchParams.get("start_date")!.slice(0, 4));
    return new Response(JSON.stringify(archive(y)), { status: 200 });
  }) as typeof fetch;

  it("needs a location; then loads last year once and keeps it", async () => {
    expect(await getClimate(db, owner, farm)).toEqual({ status: "no_location" });
    await expect(refreshClimate(db, owner, farm, { force: true, fetchImpl })).rejects.toThrow(/location first/);
    await updateFarmOptions(db, owner, farm, { latitude: "41.0", longitude: "29.0", rotationYears: "1" });
    expect(await getClimate(db, owner, farm)).toMatchObject({ status: "none" });
    await expect(refreshClimate(db, worker, farm, { force: true, fetchImpl })).rejects.toThrow(/permission/);
    const r = await refreshClimate(db, owner, farm, { force: true, fetchImpl });
    expect(r).toMatchObject({ status: "ok", provider: "Open-Meteo", latitude: 41 });
    if (r.status !== "ok") throw new Error("unreachable");
    expect(r.summary.year).toBe(year - 1);
    expect(r.summary.months).toHaveLength(12);
    expect(r.summary.months[0]!.frostDays).toBeGreaterThan(0);
    expect(r.summary.lastFrost).not.toBeNull();
    expect(calls).toBe(1);
    await refreshClimate(db, owner, farm, { force: true, fetchImpl }); // within a day: not asked again
    expect(calls).toBe(1);
    expect(await getClimate(db, worker, farm)).toMatchObject({ status: "ok" });
  });
  it("a failing service leaves the old record and says so", async () => {
    const down = (async () => new Response("no", { status: 503 })) as typeof fetch;
    const later = new Date(Date.now() + 3 * 24 * 3600_000);
    await expect(refreshClimate(db, owner, farm, { force: true, fetchImpl: down, now: later })).rejects.toThrow(/answered 503/);
    expect(await getClimate(db, owner, farm)).toMatchObject({ status: "ok" });
  });
  it("estimates library crops only, slower in the cold months", async () => {
    const c = await getClimate(db, owner, farm);
    if (c.status !== "ok") throw new Error("no climate");
    await saveWorkbook(db, owner, farm, { crops: [...(await loadWorkbook(db, owner, farm)).crops, { key: "own", values: { name: "Our own bean", days_to_harvest: "70" } }] });
    const t = await maturityTable(db, owner, farm, c.summary, c.latitude, year);
    expect(t.skipped).toBe(1);
    const tom = t.crops.find((x) => x.label === "Tomato")!;
    expect(tom.type).toBe("warm");
    expect(tom.months).toHaveLength(12);
    const june = tom.months[5]!.days!;
    expect(june).toBeGreaterThanOrEqual(tom.packetDays);
    expect(tom.months[10]!.days === null || tom.months[10]!.days! > june).toBe(true);
    const let_ = t.crops.find((x) => x.label === "Lettuce")!;
    expect(let_.type).toBe("cool");
    expect(let_.months[3]!.days!).toBeLessThan(let_.packetDays * 2);
  });
});

describe("backup carries the new records", () => {
  it("beds, estimates, seed lots with their ledger, and note photos survive a restore", async () => {
    const backup = await exportFarm(db, owner, farm);
    expect(backup.version).toBe(4);
    const { farmId: copy, counts } = await restoreFarm(db, owner, JSON.parse(JSON.stringify(backup)), "V16 copy");
    const src = await seedInventory(db, owner, farm);
    const dst = await seedInventory(db, owner, copy);
    expect(counts.seed_lots).toBeGreaterThan(0);
    expect(dst.lots.map((l) => [l.lot_number, l.balance, l.movements.length]).sort()).toEqual(src.lots.map((l) => [l.lot_number, l.balance, l.movements.length]).sort());
    const a = await cropMap(db, owner, farm, mapYear);
    const b = await cropMap(db, owner, copy, mapYear);
    expect(b.blocks.map((x) => [x.name, x.beds])).toEqual(a.blocks.map((x) => [x.name, x.beds]));
    expect(b.placed.map((p) => [p.code, p.bedFrom, p.bedSpan]).sort()).toEqual(a.placed.map((p) => [p.code, p.bedFrom, p.bedSpan]).sort());
    expect(b.score.overall).toBeCloseTo(a.score.overall!, 6);
    const log = (await listLogs(db, owner, copy)).find((l) => l.title === "Late blight starting")!;
    expect(log.has_photo).toBe(true);
    expect((await getLogPhoto(db, owner, copy, log.id)).bytes.byteLength).toBe(2004);
    // Auto movements still point at the copy's own task, so reopening it there works.
    const moved = await db.query<{ source_key: string }>(`SELECT source_key FROM seed_movements WHERE farm_id=$1 AND source_key IS NOT NULL`, [copy]);
    for (const m of moved.rows) expect((await db.query(`SELECT 1 FROM tasks WHERE farm_id=$1 AND id=$2`, [copy, m.source_key.slice(5)])).rows).toHaveLength(1);
  });
});
