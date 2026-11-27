// Successions, seed order list, dashboard figures, and quick planning actions.
import { withReschedule, type RescheduleDecisions } from "./reschedule";
import type { Database, Queryable } from "./db-core";
import { assertCan, audit, isUuid } from "./farms";
import { invalid, notFound } from "./errors";
import { seasonPlan, upcomingSteps } from "./cropbook";
import { cropLabel } from "@/domain/crops";
import { isIsoDate, todayIn } from "@/domain/dates";
import { can } from "@/domain/permissions";
import { occupancy, type PlanBatch } from "@/domain/planning";
import { countByWeek, monthsOf, occupancyByMonth, plantsForArea, seedsNeeded, spreadByMonth, succession } from "@/domain/season";
import { toSquareMetres, type AreaUnit } from "@/domain/geo";

interface CropRow {
  id: string;
  name: string;
  variety: string;
  nursery_days: number | null;
  days_to_harvest: number | null;
  harvest_weeks: number | null;
  spacing_cm: number | null;
  row_spacing_cm: number | null;
  germination_pct: number | null;
}

async function loadCrop(q: Queryable, farmId: string, cropId: string): Promise<CropRow> {
  if (!isUuid(cropId)) throw invalid("Choose a crop.");
  const r = await q.query<CropRow>(
    `SELECT id, name, variety, nursery_days, days_to_harvest, harvest_weeks, spacing_cm::float8 AS spacing_cm, row_spacing_cm::float8 AS row_spacing_cm, germination_pct
       FROM crops WHERE id=$1 AND farm_id=$2 AND archived_at IS NULL`,
    [cropId, farmId],
  );
  if (!r.rows[0]) throw notFound("Crop not found.");
  return r.rows[0];
}

export interface SuccessionRequest {
  cropId: string;
  firstSowing: string;
  count: number | string;
  everyDays: number | string;
  blockId?: string;
  quantity?: string;
  quantityUnit?: string;
}

async function blockArea(q: Queryable, farmId: string, blockId: string | null) {
  if (!blockId) return null;
  if (!isUuid(blockId)) throw invalid("Invalid block.");
  const b = await q.query<{ name: string; area: number | null; area_unit: AreaUnit }>(`SELECT name, area::float8 AS area, area_unit FROM blocks WHERE id=$1 AND farm_id=$2 AND archived_at IS NULL`, [blockId, farmId]);
  if (!b.rows[0]) throw invalid("That block is not on this farm.");
  return { name: b.rows[0].name, m2: b.rows[0].area ? toSquareMetres(b.rows[0].area, b.rows[0].area_unit) : null };
}

function cleanRequest(r: SuccessionRequest) {
  if (!isIsoDate(r.firstSowing)) throw invalid("Choose the first sowing date.");
  const count = Number(r.count);
  const every = Number(r.everyDays);
  if (!Number.isInteger(count) || count < 1 || count > 52) throw invalid("Number of plantings: 1 to 52.");
  if (count > 1 && (!Number.isInteger(every) || every < 1 || every > 365)) throw invalid("Gap between plantings: 1 to 365 days.");
  const qty = r.quantity?.trim() ? Number(r.quantity.trim().replace(",", ".")) : null;
  if (qty !== null && (!Number.isFinite(qty) || qty <= 0)) throw invalid("Plants per planting must be more than 0.");
  return { count, every: count > 1 ? every : 0, qty, unit: r.quantityUnit?.trim().slice(0, 30) || "plants", blockId: r.blockId?.trim() || null };
}

/** Preview: dates and plant numbers, nothing saved. */
export async function previewSuccession(db: Queryable, userId: string, farmId: string, r: SuccessionRequest) {
  await assertCan(db, userId, farmId, "farm.view");
  const c = cleanRequest(r);
  const crop = await loadCrop(db, farmId, r.cropId);
  const block = await blockArea(db, farmId, c.blockId);
  const fromArea = block?.m2 && crop.spacing_cm && crop.row_spacing_cm ? plantsForArea(block.m2, crop.spacing_cm, crop.row_spacing_cm) : null;
  const plants = c.qty ?? fromArea;
  return {
    crop: { label: cropLabel(crop), nurseryDays: crop.nursery_days, daysToHarvest: crop.days_to_harvest, spacing: crop.spacing_cm, rowSpacing: crop.row_spacing_cm, germination: crop.germination_pct },
    block,
    plants,
    plantsSource: c.qty ? "typed" : fromArea ? "block area and spacing" : null,
    seeds: plants ? seedsNeeded(plants, crop.germination_pct) : null,
    rows: succession({ firstSowing: r.firstSowing, count: c.count, everyDays: c.every, nurseryDays: crop.nursery_days, daysToHarvest: crop.days_to_harvest, harvestWeeks: crop.harvest_weeks }),
  };
}

/** Creates the planned batches (status "planned") in one transaction. */
export async function createSuccession(db: Database, userId: string, farmId: string, r: SuccessionRequest) {
  await assertCan(db, userId, farmId, "records.edit");
  const preview = await previewSuccession(db, userId, farmId, r);
  const c = cleanRequest(r);
  return db.tx(async (q) => {
    const crop = await loadCrop(q, farmId, r.cropId);
    const prefix = `${crop.name.replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase() || "BAT"}-${r.firstSowing.slice(2, 4)}`;
    const existing = await q.query<{ batch_code: string }>(`SELECT batch_code FROM plantings WHERE farm_id=$1 AND archived_at IS NULL AND batch_code ILIKE $2`, [farmId, `${prefix}-%`]);
    let n = existing.rows.reduce((m, x) => Math.max(m, Number(x.batch_code.split("-").pop()) || 0), 0);
    const codes: string[] = [];
    for (const row of preview.rows) {
      const code = `${prefix}-${String(++n).padStart(2, "0")}`;
      await q.query(
        `INSERT INTO plantings (farm_id, batch_code, crop_id, block_id, sown_on, planted_on, ends_on, quantity, quantity_unit, spacing_cm, row_spacing_cm, watering, status)
         SELECT $1,$2,$3,$4,$5,$6,$7,$8,$9, c.spacing_cm, c.row_spacing_cm, c.watering, 'planned' FROM crops c WHERE c.id=$3 AND c.farm_id=$1`,
        [farmId, code, crop.id, c.blockId, row.sownOn, row.plantedOn, row.harvestEnd, preview.plants, preview.plants ? c.unit : null],
      );
      codes.push(code);
    }
    await audit(q, farmId, userId, "create_succession", "crop", crop.id, { codes });
    return { codes };
  });
}

/** Seeds to buy for batches not yet sown (status "planned"). */
export async function seedOrder(db: Queryable, userId: string, farmId: string, safetyPct = 15) {
  await assertCan(db, userId, farmId, "farm.view");
  const r = await db.query<{ crop_id: string; name: string; variety: string; germination_pct: number | null; seed_status: string; batches: number; plants: number | null; missing: number; first_sowing: string | null }>(
    `SELECT c.id AS crop_id, c.name, c.variety, c.germination_pct, c.seed_status, count(*)::int AS batches,
            sum(p.quantity)::float8 AS plants, count(*) FILTER (WHERE p.quantity IS NULL)::int AS missing,
            min(COALESCE(p.sown_on, p.planted_on))::text AS first_sowing
       FROM plantings p JOIN crops c ON c.id=p.crop_id AND c.farm_id=p.farm_id
      WHERE p.farm_id=$1 AND p.archived_at IS NULL AND p.status='planned'
      GROUP BY c.id, c.name, c.variety, c.germination_pct, c.seed_status ORDER BY min(COALESCE(p.sown_on, p.planted_on)) NULLS LAST, lower(c.name)`,
    [farmId],
  );
  return r.rows.map((x) => ({ ...x, label: cropLabel(x), seeds: x.plants ? seedsNeeded(x.plants, x.germination_pct, safetyPct) : null, safetyPct }));
}

export async function dashboard(db: Queryable, userId: string, farmId: string, year: number) {
  const { farm, role } = await assertCan(db, userId, farmId, "farm.view");
  const today = todayIn(farm.timezone);
  const months = monthsOf(year);
  const ys = `${year}-01-01`;
  const ye = `${year}-12-31`;
  const plan = await seasonPlan(db, userId, farmId);
  const inYear = plan.rows.filter((r) => r.sowing && r.sowing <= ye && (r.end ?? "9999-12-31") >= ys);
  const plannedByMonth: Record<string, number> = {};
  for (const r of plan.rows)
    if (r.plannedRevenue && r.harvestStart) for (const [m, v] of Object.entries(spreadByMonth(r.plannedRevenue, r.harvestStart, r.end ?? r.harvestStart))) plannedByMonth[m] = (plannedByMonth[m] ?? 0) + v;
  const showMoney = can(role, "finance.view");
  const actual = showMoney
    ? await db.query<{ m: string; total: string }>(`SELECT to_char(sold_on, 'YYYY-MM') AS m, sum(total_minor) AS total FROM sales WHERE farm_id=$1 AND status='open' AND currency=$2 AND sold_on BETWEEN $3 AND $4 GROUP BY 1`, [farmId, farm.currency, ys, ye])
    : { rows: [] };
  const actualByMonth = Object.fromEntries(actual.rows.map((x) => [x.m, Number(x.total)]));
  const blocks = await db.query<{ id: string }>(`SELECT id FROM blocks WHERE farm_id=$1 AND archived_at IS NULL`, [farmId]);
  const spans = plan.rows
    .filter((r) => r.block && r.plantedOn)
    .map((r) => {
      const o = occupancy({ plantedOn: r.plantedOn, endsOn: r.end, expectedHarvestOn: r.harvestStart, status: r.status } as PlanBatch);
      return o ? { blockId: "", start: o.start, end: o.end, id: r.id } : null;
    });
  const blockOf = await db.query<{ id: string; block_id: string }>(`SELECT id, block_id FROM plantings WHERE farm_id=$1 AND block_id IS NOT NULL AND archived_at IS NULL`, [farmId]);
  const bmap = new Map(blockOf.rows.map((x) => [x.id, x.block_id]));
  const occ = occupancyByMonth(
    blocks.rows.map((b) => b.id),
    spans.filter(Boolean).map((s) => ({ ...s!, blockId: bmap.get(s!.id) ?? "" })),
    year,
  );
  const dist = new Map<string, { label: string; art: string | null; plantings: number; plants: number; areaM2: number; planned: number }>();
  for (const r of inYear) {
    const d = dist.get(r.cropId) ?? { label: r.label, art: r.art, plantings: 0, plants: 0, areaM2: 0, planned: 0 };
    d.plantings++;
    d.plants += r.quantity ?? 0;
    if (r.quantity && r.spacing && r.rowSpacing) d.areaM2 += (r.quantity * r.spacing * r.rowSpacing) / 10_000;
    d.planned += r.plannedRevenue ?? 0;
    dist.set(r.cropId, d);
  }
  const tasks = await db.query<{ due_on: string; status: string; source_key: string | null; title: string }>(`SELECT due_on::text AS due_on, status, source_key, title FROM tasks WHERE farm_id=$1 AND due_on IS NOT NULL AND due_on >= $2`, [farmId, today]);
  const steps = await upcomingSteps(db, farmId, today);
  const openTasks = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM tasks WHERE farm_id=$1 AND status='open'`, [farmId]);
  return {
    year,
    today,
    currency: farm.currency,
    showMoney,
    kpis: {
      plantings: inYear.length,
      // Counted in the months it is harvested, so it always matches the monthly chart.
      plannedRevenue: showMoney ? months.reduce((s, m) => s + Math.round(plannedByMonth[m] ?? 0), 0) : null,
      actualRevenue: showMoney ? Object.values(actualByMonth).reduce((a, b) => a + b, 0) : null,
      openTasks: openTasks.rows[0]!.n,
    },
    revenueByMonth: months.map((m) => ({ month: m, planned: Math.round(plannedByMonth[m] ?? 0), actual: actualByMonth[m] ?? 0 })),
    occupancy: months.map((m) => ({ month: m, share: occ[m] ?? 0 })),
    distribution: [...dist.values()].sort((a, b) => b.plantings - a.plantings || a.label.localeCompare(b.label)),
    workload: (() => {
      // Open tasks plus schedule steps that are not tasks yet, by kind of work.
      const items = [
        ...tasks.rows.filter((x) => x.status === "open").map((x) => ({ date: x.due_on, kind: taskKind(x.source_key, x.title) })),
        ...steps.map((x) => ({ date: x.date, kind: x.kind === "feed" ? ("feeding" as const) : x.kind === "stage" ? ("other" as const) : x.title === "Sow in the nursery" ? ("nursery" as const) : x.title === "Harvest starts" ? ("harvest" as const) : ("planting" as const) })),
      ];
      const kinds = ["nursery", "planting", "feeding", "harvest", "other"] as const;
      const per = Object.fromEntries(kinds.map((k) => [k, countByWeek(items.filter((i) => i.kind === k).map((i) => i.date), today, 26)]));
      return per.nursery!.map((w, i) => ({ week: w.week, ...Object.fromEntries(kinds.map((k) => [k, per[k]![i]!.count])) })) as { week: string; nursery: number; planting: number; feeding: number; harvest: number; other: number }[];
    })(),
  };
}

export async function rescheduleTask(db: Queryable, userId: string, farmId: string, taskId: string, dueOn: string) {
  await assertCan(db, userId, farmId, "tasks.manage");
  if (!isUuid(taskId)) throw notFound("Task not found.");
  if (!isIsoDate(dueOn)) throw invalid("Date is not valid.");
  const r = await db.query(`UPDATE tasks SET due_on=$3, revision=revision+1, updated_at=now() WHERE id=$1 AND farm_id=$2 AND status='open' RETURNING id`, [taskId, farmId, dueOn]);
  if (!r.rows.length) throw notFound("Task not found.");
  await audit(db, farmId, userId, "reschedule", "task", taskId, { dueOn });
}

/** Puts a batch in a block (or takes it out). Its open schedule tasks follow; the change is previewed first when they do. */
export async function assignBlock(db: Database, userId: string, farmId: string, batchId: string, blockId: string | null, confirm?: RescheduleDecisions, mode: "save" | "preview" = "save") {
  const { farm } = await assertCan(db, userId, farmId, "records.edit");
  if (!isUuid(batchId)) throw notFound("Batch not found.");
  if (blockId && !isUuid(blockId)) throw invalid("Invalid block.");
  return withReschedule(
    db,
    { farmId, userId, today: todayIn(farm.timezone), rotationYears: farm.settings?.rotationYears ?? 0 },
    confirm,
    async (q) => {
      if (blockId) {
        const b = await q.query(`SELECT 1 FROM blocks WHERE id=$1 AND farm_id=$2 AND archived_at IS NULL`, [blockId, farmId]);
        if (!b.rows.length) throw invalid("That block is not on this farm.");
      }
      const r = await q.query(`UPDATE plantings SET block_id=$3, revision=revision+1, updated_at=now() WHERE id=$1 AND farm_id=$2 AND archived_at IS NULL RETURNING id`, [batchId, farmId, blockId]);
      if (!r.rows.length) throw notFound("Batch not found.");
      await audit(q, farmId, userId, "assign_block", "planting", batchId, { blockId });
    },
    mode,
  );
}

export const SEED_STATUSES = ["to_order", "ordered", "received", "have"] as const;
export async function setSeedStatus(db: Queryable, userId: string, farmId: string, cropId: string, status: string) {
  await assertCan(db, userId, farmId, "records.edit");
  if (!isUuid(cropId)) throw notFound("Crop not found.");
  if (!(SEED_STATUSES as readonly string[]).includes(status)) throw invalid("Unknown status.");
  await db.query(`UPDATE crops SET seed_status=$3, updated_at=now() WHERE id=$1 AND farm_id=$2`, [cropId, farmId, status]);
  await audit(db, farmId, userId, "seed_status", "crop", cropId, { status });
}

/** Kind of work for the workload graph, from where the task came from. */
export function taskKind(sourceKey: string | null, title: string): "nursery" | "planting" | "feeding" | "harvest" | "other" {
  const k = sourceKey ?? "";
  if (k.includes(":ms:sow")) return /nursery/i.test(title) ? "nursery" : "planting";
  if (k.includes(":ms:transplant")) return "planting";
  if (k.includes(":ms:harvest") || /harvest/i.test(title)) return "harvest";
  if (k.includes(":feed:") || /^.*feed/i.test(title)) return "feeding";
  return "other";
}

/** What the batch editor needs to show its live summary. */
export async function batchEditorOptions(db: Queryable, farmId: string) {
  const crops = await db.query<{ id: string; name: string; variety: string; nursery_days: number | null; days_to_harvest: number | null; harvest_weeks: number | null; spacing_cm: number | null; row_spacing_cm: number | null; yield_per_plant: number | null; yield_unit: string | null; planned_price_minor: string | null; germination_pct: number | null }>(
    `SELECT id, name, variety, nursery_days, days_to_harvest, harvest_weeks, spacing_cm::float8 AS spacing_cm, row_spacing_cm::float8 AS row_spacing_cm,
            yield_per_plant::float8 AS yield_per_plant, yield_unit, planned_price_minor, germination_pct
       FROM crops WHERE farm_id=$1 AND archived_at IS NULL ORDER BY lower(name), lower(variety)`,
    [farmId],
  );
  const blocks = await db.query<{ id: string; name: string; area: number | null; area_unit: AreaUnit }>(`SELECT id, name, area::float8 AS area, area_unit FROM blocks WHERE farm_id=$1 AND archived_at IS NULL ORDER BY lower(name)`, [farmId]);
  return {
    crops: crops.rows.map((c) => ({ ...c, label: cropLabel(c), planned_price_minor: c.planned_price_minor === null ? null : Number(c.planned_price_minor) })),
    blocks: blocks.rows.map((b) => ({ id: b.id, label: b.name, m2: b.area ? toSquareMetres(b.area, b.area_unit) : null })),
  };
}
