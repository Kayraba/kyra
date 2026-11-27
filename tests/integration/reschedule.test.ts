// A planting change must carry through to the crew: open schedule tasks follow the batch.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openEmbedded, openPostgres, type Database } from "@/server/db-core";
import { createUser } from "@/server/auth-core";
import { acceptInvite, createFarm, createInvite } from "@/server/farms";
import { loadWorkbook, saveWorkbook } from "@/server/workbook";
import { addFromLibrary, batchSchedule, createScheduleTasks } from "@/server/cropbook";
import { listTasks, setTaskDone, todaySummary } from "@/server/operations";
import { assignBlock, rescheduleTask } from "@/server/season";
import { fieldSnapshot } from "@/server/field";
import { addDays, todayIn } from "@/domain/dates";

let db: Database;
let owner: string, worker: string, farm: string;
const today = todayIn("UTC");
const T = "Transplant into the field";

async function row(code: string) {
  const wb = await loadWorkbook(db, owner, farm);
  return wb.plantings.find((p) => p.values.batch_code === code)!;
}
const task = async (title: string, status: "open" | "done" = "open") => (await listTasks(db, owner, farm, { status })).find((t) => t.title === title);

beforeAll(async () => {
  db = process.env.TEST_DATABASE_URL ? await openPostgres(process.env.TEST_DATABASE_URL) : await openEmbedded();
  const u = async (e: string) => (await createUser(db, { name: e.split("@")[0]!, email: e, password: "a long password 1" })).id;
  owner = await u("own-r@example.com");
  worker = await u("wrk-r@example.com");
  farm = (await createFarm(db, owner, { name: "Resched", timezone: "UTC" })).id;
  await acceptInvite(db, worker, (await createInvite(db, owner, farm, "worker")).token);
  await addFromLibrary(db, owner, farm, "tomato");
  const r = await saveWorkbook(db, owner, farm, {
    blocks: [{ key: "a", values: { name: "Block A", area: "500" } }, { key: "b", values: { name: "Block B", area: "500" } }],
    plantings: [
      { key: "1", values: { batch_code: "TOM-1", crop: "Tomato", block: "Block A", sown_on: addDays(today, -5), planted_on: addDays(today, 30), quantity: "100", status: "planned" } },
      { key: "2", values: { batch_code: "TOM-2", crop: "Tomato", block: "Block B", sown_on: addDays(today, -18), planted_on: addDays(today, 17), quantity: "100", status: "planned" } },
    ],
  });
  expect(r.ok).toBe(true);
  for (const code of ["TOM-1", "TOM-2"]) await createScheduleTasks(db, owner, farm, (await row(code)).id!);
});
afterAll(async () => db.close());

describe("moving a batch", () => {
  it("REGRESSION: the open transplant task follows the batch when its date moves seven days", async () => {
    const before = await row("TOM-1");
    const old = await task(`TOM-1: ${T}`);
    expect(old!.due_on).toBe(addDays(today, 30));
    const first = await saveWorkbook(db, owner, farm, { plantings: [{ key: "1", id: before.id, revision: before.revision, values: { ...before.values, planted_on: addDays(today, 37) } }] });
    // The change touches crew tasks, so it is shown first and nothing is saved yet.
    expect(first.ok).toBe(false);
    if (first.ok || !("preview" in first) || !first.preview) throw new Error("expected a preview");
    expect((await row("TOM-1")).values.planted_on).toBe(addDays(today, 30));
    const p = first.preview.batches.find((b) => b.code === "TOM-1")!;
    expect(p.move.find((m) => m.title === `TOM-1: ${T}`)).toMatchObject({ from: addDays(today, 30), to: addDays(today, 37) });
    expect(first.preview.batches.some((b) => b.code === "TOM-2")).toBe(false);
    // Confirm with the preview's token: batch and tasks change together.
    const saved = await saveWorkbook(db, owner, farm, { plantings: [{ key: "1", id: before.id, revision: before.revision, values: { ...before.values, planted_on: addDays(today, 37) } }] }, { token: first.preview.token });
    expect(saved.ok).toBe(true);
    const moved = await task(`TOM-1: ${T}`);
    expect(moved).toMatchObject({ id: old!.id, due_on: addDays(today, 37) }); // same task, new date
    const sched = await batchSchedule(db, owner, farm, before.id!);
    expect(sched.items.find((i) => i.title === T)).toMatchObject({ date: addDays(today, 37), taskExists: true });
    // Generating tasks again never duplicates the transplant task (a stage that used to share its day is now a step of its own).
    await createScheduleTasks(db, owner, farm, before.id!);
    expect((await createScheduleTasks(db, owner, farm, before.id!)).created).toBe(0);
    expect((await listTasks(db, owner, farm)).filter((t) => t.title === `TOM-1: ${T}`)).toHaveLength(1);
    // The other batch of the same crop is untouched.
    expect((await task(`TOM-2: ${T}`))!.due_on).toBe(addDays(today, 17));
    expect((await row("TOM-2")).values.planted_on).toBe(addDays(today, 17));
  });

  it("shows what moves, what stays and what needs a decision — then saves exactly that, or stops if things changed", async () => {
    const before = await row("TOM-2");
    const open = async () => (await listTasks(db, owner, farm, { status: "open" })).filter((t) => t.batch_code === "TOM-2");
    const feed21 = (await open()).find((t) => t.due_on === addDays(today, 3) && t.title.includes("Feed:"))!; // day 21
    const feed30 = (await open()).find((t) => t.due_on === addDays(today, 12) && t.title.includes("Feed:"))!; // day 30
    const feed56 = (await open()).find((t) => t.due_on === addDays(today, 38) && t.title.includes("Feed:"))!; // day 56
    const feed63 = (await open()).find((t) => t.due_on === addDays(today, 45) && t.title.includes("Feed:"))!; // day 63
    const transplant = (await task(`TOM-2: ${T}`))!;
    await db.query(`UPDATE tasks SET assigned_to=$2 WHERE id=$1`, [feed21.id, worker]);
    await setTaskDone(db, owner, farm, feed63.id, true, "Done early"); // a finished task
    await rescheduleTask(db, owner, farm, transplant.id, addDays(today, 20)); // moved by hand
    // Tasks from before this version carry no "scheduled" date: one sits on its schedule date, one doesn't.
    await db.query(`UPDATE tasks SET scheduled_on=NULL WHERE id = ANY($1::uuid[])`, [[feed56.id, feed30.id]]);
    await db.query(`UPDATE tasks SET due_on=$2 WHERE id=$1`, [feed30.id, addDays(today, 13)]);

    // Three days earlier, and into Block A where TOM-1 already grows.
    const change = { plantings: [{ key: "2", id: before.id, revision: before.revision, values: { ...before.values, sown_on: addDays(today, -21), planted_on: addDays(today, 14), block: "Block A" } }] };
    const first = await saveWorkbook(db, owner, farm, change);
    if (first.ok || !first.preview) throw new Error("expected a preview");
    const p = first.preview.batches.find((b) => b.code === "TOM-2")!;
    expect(first.preview.batches).toHaveLength(1); // TOM-1 is not touched
    expect(p.changes).toEqual(expect.arrayContaining([expect.stringMatching(/^Sown in nursery:/), expect.stringMatching(/^Planted on:/), "Block: Block B → Block A"]));
    expect(p.harvest).toEqual({ before: addDays(today, 82), after: addDays(today, 79) }); // estimate follows the sowing date
    expect(p.block).toEqual({ before: "Block B", after: "Block A" });
    expect(p.move.find((m) => m.taskId === feed21.id)).toMatchObject({ from: addDays(today, 3), to: today, assignee: "wrk-r" });
    expect(p.move.some((m) => m.taskId === feed56.id)).toBe(true); // old task still on its schedule date: clearly not overridden
    expect(p.keep).toEqual(expect.arrayContaining([expect.objectContaining({ taskId: feed63.id, reason: "done" }), expect.objectContaining({ taskId: transplant.id, reason: "moved by hand" })]));
    expect(p.review).toEqual([expect.objectContaining({ taskId: feed30.id, from: addDays(today, 13), to: addDays(today, 9) })]);
    expect(first.preview.warnings.join(" ")).toMatch(/TOM-1.*TOM-2|TOM-2.*TOM-1/); // two batches in Block A at once
    expect((await row("TOM-2")).values.block).toBe("Block B"); // nothing saved by the preview

    // Someone else moves a task after the preview: the confirmation is refused and a fresh preview comes back.
    await rescheduleTask(db, owner, farm, feed56.id, addDays(today, 40));
    const stale = await saveWorkbook(db, owner, farm, change, { token: first.preview.token });
    if (stale.ok || !stale.preview) throw new Error("expected a fresh preview");
    expect(stale.preview.stale).toBe(true);
    expect(stale.message).toMatch(/changed since/);
    expect(stale.preview.token).not.toBe(first.preview.token);
    expect((await row("TOM-2")).values.planted_on).toBe(addDays(today, 17));
    expect((await listTasks(db, owner, farm)).find((t) => t.id === feed21.id)!.due_on).toBe(addDays(today, 3));

    // Confirm the fresh preview; the unclear task is moved on the owner's say-so.
    const saved = await saveWorkbook(db, owner, farm, change, { token: stale.preview.token, review: { [feed30.id]: "move" } });
    expect(saved.ok).toBe(true);
    const all = await listTasks(db, owner, farm);
    const by = (id: string) => all.find((t) => t.id === id)!;
    expect(by(feed21.id)).toMatchObject({ due_on: today, assignee_name: "wrk-r", block_name: "Block A", status: "open" }); // same task, same person, new date and block
    expect(by(feed30.id).due_on).toBe(addDays(today, 9));
    expect(by(feed56.id).due_on).toBe(addDays(today, 40)); // the hand-moved date wins
    expect(by(transplant.id)).toMatchObject({ due_on: addDays(today, 20), block_name: "Block A" });
    expect(by(feed63.id)).toMatchObject({ status: "done", due_on: addDays(today, 45), completion_note: "Done early" });
    expect((await row("TOM-2")).values).toMatchObject({ block: "Block A", planted_on: addDays(today, 14) });
    // Saving the same thing again changes nothing and needs no confirmation.
    const again = await row("TOM-2");
    expect((await saveWorkbook(db, owner, farm, { plantings: [{ key: "2", id: again.id, revision: again.revision, values: again.values }] })).ok).toBe(true);
    expect((await listTasks(db, owner, farm)).filter((t) => t.batch_code === "TOM-2").length).toBe(all.filter((t) => t.batch_code === "TOM-2").length);

    // Today and the phone's offline copy show the revised plan.
    expect((await todaySummary(db, worker, farm)).tasksDue.map((t) => t.id)).toContain(feed21.id);
    const snap = await fieldSnapshot(db, worker, farm);
    expect(snap.tasks.find((t) => t.id === feed21.id)).toMatchObject({ due_on: today, block_name: "Block A", mine: true });
  });

  it("a hand-moved task stays put on later moves too, and a standalone task is never touched", async () => {
    const [own] = await (await import("@/server/operations")).createTasks(db, owner, farm, { title: "Fix the gate", dueOn: addDays(today, 2), plantingId: (await row("TOM-2")).id });
    const r = await row("TOM-2");
    const change = { plantings: [{ key: "2", id: r.id, revision: r.revision, values: { ...r.values, planted_on: addDays(today, 15) } }] };
    const first = await saveWorkbook(db, owner, farm, change);
    // The transplant task was moved by hand earlier, so this change moves nothing — but it is still shown.
    if (first.ok || !first.preview) throw new Error("expected a preview");
    expect(first.preview.batches[0]!.move).toEqual([]);
    expect(first.preview.batches[0]!.keep.some((k) => k.reason === "moved by hand" && k.title === `TOM-2: ${T}`)).toBe(true);
    expect((await saveWorkbook(db, owner, farm, change, { token: first.preview.token })).ok).toBe(true);
    const all = await listTasks(db, owner, farm);
    expect(all.find((t) => t.title === `TOM-2: ${T}`)!.due_on).toBe(addDays(today, 20));
    expect(all.find((t) => t.id === own)).toMatchObject({ due_on: addDays(today, 2), title: "Fix the gate" });
  });

  it("steps that drop out of the schedule are shown and resolved explicitly — never left looking like current work", async () => {
    const r = await row("TOM-1");
    // The block is needed sooner: late feeding steps fall outside the batch's season.
    const change = { plantings: [{ key: "1", id: r.id, revision: r.revision, values: { ...r.values, ends_on: addDays(today, 60) } }] };
    const first = await saveWorkbook(db, owner, farm, change);
    if (first.ok || !first.preview) throw new Error("expected a preview");
    const gone = first.preview.batches[0]!.obsolete;
    expect(gone.length).toBeGreaterThanOrEqual(3);
    const [a, b, c] = gone;
    expect((await saveWorkbook(db, owner, farm, change, { token: first.preview.token, obsolete: { [a!.taskId]: "remove", [b!.taskId]: "keep" } })).ok).toBe(true);
    const all = await listTasks(db, owner, farm);
    expect(all.some((t) => t.id === a!.taskId)).toBe(false); // removed on request
    expect(all.find((t) => t.id === b!.taskId)).toMatchObject({ source_key: null, schedule_state: null, status: "open" }); // now an ordinary task
    expect(all.find((t) => t.id === c!.taskId)).toMatchObject({ schedule_state: "obsolete", status: "open" }); // marked, waiting for a decision
    // If the plan changes back, the marked task is simply current again.
    const r2 = await row("TOM-1");
    const back = { plantings: [{ key: "1", id: r2.id, revision: r2.revision, values: { ...r2.values, ends_on: "" } }] };
    const p2 = await saveWorkbook(db, owner, farm, back);
    const done = p2.ok ? p2 : await saveWorkbook(db, owner, farm, back, { token: p2.preview!.token });
    expect(done.ok).toBe(true);
  });

  it("reassigning the block from the season plan uses the same preview", async () => {
    const r = await row("TOM-1");
    const blockB = (await loadWorkbook(db, owner, farm)).refs.blocks.find((b) => b.label === "Block B")!.id;
    const first = await assignBlock(db, owner, farm, r.id!, blockB);
    if (first.ok) throw new Error("expected a preview");
    expect(first.preview.batches[0]).toMatchObject({ code: "TOM-1", block: { before: "Block A", after: "Block B" }, move: [] });
    expect((await row("TOM-1")).values.block).toBe("Block A");
    await expect(assignBlock(db, worker, farm, r.id!, blockB)).rejects.toThrow(/permission/);
    expect((await assignBlock(db, owner, farm, r.id!, blockB, { token: "wrong" })).ok).toBe(false);
    expect((await assignBlock(db, owner, farm, r.id!, blockB, { token: first.preview.token })).ok).toBe(true);
    const mine = (await listTasks(db, owner, farm, { status: "open" })).filter((t) => t.batch_code === "TOM-1" && t.source_key);
    expect(mine.length).toBeGreaterThan(0);
    expect(mine.every((t) => t.block_name === "Block B")).toBe(true);
  });

  it("work ticked off on a phone is refused if the task changed after the phone downloaded it", async () => {
    const snap = await fieldSnapshot(db, worker, farm);
    const t = snap.tasks.find((x) => x.mine)!;
    await rescheduleTask(db, owner, farm, t.id, addDays(today, 1)); // the plan changes while the phone is offline
    const { applyMutations } = await import("@/server/field");
    const stale = await applyMutations(db, worker, farm, [{ key: "phone-stale-01", type: "task_done", data: { taskId: t.id, seen: t.revision } }]);
    expect(stale[0]).toMatchObject({ status: "rejected" });
    expect(stale[0]!.message).toMatch(/changed after your phone last updated — it is now due/);
    expect((await listTasks(db, owner, farm)).find((x) => x.id === t.id)!.status).toBe("open");
    const fresh = (await fieldSnapshot(db, worker, farm)).tasks.find((x) => x.id === t.id)!;
    expect(await applyMutations(db, worker, farm, [{ key: "phone-fresh-01", type: "task_done", data: { taskId: t.id, seen: fresh.revision } }])).toEqual([{ key: "phone-fresh-01", status: "applied" }]);
  });
});
