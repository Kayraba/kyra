// Pages must not run one query per batch: query counts stay flat as the farm grows.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openEmbedded, type Database, type Queryable } from "@/server/db-core";
import { createUser } from "@/server/auth-core";
import { createFarm } from "@/server/farms";
import { addFromLibrary, feedingDue, seasonPlan } from "@/server/cropbook";
import { createSuccession, dashboard } from "@/server/season";
import { todaySummary } from "@/server/operations";
import { applicationOptions, applicationReport, fertiliserNeeds } from "@/server/fertiliser";
import { addDays, todayIn } from "@/domain/dates";

let db: Database;
let owner: string;
let farm: string;
let crop: string;

function counting(base: Database) {
  let n = 0;
  const wrap = (q: Queryable): Queryable => ({ query: (sql, p) => { n++; return q.query(sql, p); } });
  const counted = { ...base, query: wrap(base).query, tx: <T,>(fn: (q: Queryable) => Promise<T>) => base.tx((q) => fn(wrap(q))) } as Database;
  return { db: counted, count: () => n, reset: () => (n = 0) };
}

async function queriesFor(fn: (d: Database) => Promise<unknown>) {
  const c = counting(db);
  await fn(c.db);
  return c.count();
}

beforeAll(async () => {
  db = await openEmbedded();
  owner = (await createUser(db, { name: "Scale", email: "scale@example.com", password: "scale password 1" })).id;
  farm = (await createFarm(db, owner, { name: "Big farm", timezone: "UTC" })).id;
  crop = await addFromLibrary(db, owner, farm, "tomato");
});
afterAll(async () => db.close());

describe("scale", () => {
  it("dashboard, today, feeding and fertiliser pages use the same number of queries for 10 or 200 batches", async () => {
    const today = todayIn("UTC");
    await createSuccession(db, owner, farm, { cropId: crop, firstSowing: addDays(today, -60), count: 10, everyDays: 7 });
    const year = Number(today.slice(0, 4));
    const small = {
      dash: await queriesFor((d) => dashboard(d, owner, farm, year)),
      today: await queriesFor((d) => todaySummary(d, owner, farm)),
      feed: await queriesFor((d) => feedingDue(d, owner, farm, 30)),
      season: await queriesFor((d) => seasonPlan(d, owner, farm)),
      fertForm: await queriesFor((d) => applicationOptions(d, owner, farm)),
      fertReport: await queriesFor((d) => applicationReport(d, owner, farm)),
      fertNeeds: await queriesFor((d) => fertiliserNeeds(d, owner, farm)),
    };
    for (let i = 0; i < 19; i++) await createSuccession(db, owner, farm, { cropId: crop, firstSowing: addDays(today, -60 + i), count: 10, everyDays: 7 });
    const t0 = Date.now();
    const big = {
      dash: await queriesFor((d) => dashboard(d, owner, farm, year)),
      today: await queriesFor((d) => todaySummary(d, owner, farm)),
      feed: await queriesFor((d) => feedingDue(d, owner, farm, 30)),
      season: await queriesFor((d) => seasonPlan(d, owner, farm)),
      fertForm: await queriesFor((d) => applicationOptions(d, owner, farm)),
      fertReport: await queriesFor((d) => applicationReport(d, owner, farm)),
      fertNeeds: await queriesFor((d) => fertiliserNeeds(d, owner, farm)),
    };
    const ms = Date.now() - t0;
    expect(big).toEqual(small);
    expect(ms).toBeLessThan(10_000); // generous; typically well under a second
  });
});
