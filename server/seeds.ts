// Seed inventory: lots, and a ledger of every change to their stock.
// A lot's balance is always the sum of its movements — it is never stored on its own.
import type { Database, Queryable } from "./db-core";
import { assertCan, audit, isUuid } from "./farms";
import { invalid, notFound } from "./errors";
import { cropLabel } from "@/domain/crops";
import { isIsoDate, todayIn } from "@/domain/dates";
import { allocateSeeds, lotState, type LotState } from "@/domain/seeds";

export interface SeedMovement {
  id: string;
  moved_on: string;
  kind: "purchase" | "seeding" | "adjustment";
  change: number;
  balance: number; // after this movement
  note: string | null;
  batch_code: string | null;
  planting_id: string | null;
  auto: boolean;
  by: string | null;
}
export interface SeedLot {
  id: string;
  crop_id: string;
  crop: string;
  art: string | null;
  supplier: string | null;
  lot_number: string | null;
  unit: "seeds" | "g";
  purchased_on: string | null;
  expires_on: string | null;
  organic: boolean;
  treated: boolean;
  pelleted: boolean;
  notes: string | null;
  balance: number;
  state: LotState;
  movements: SeedMovement[];
}

export async function seedInventory(db: Queryable, userId: string, farmId: string) {
  const { farm } = await assertCan(db, userId, farmId, "farm.view");
  const today = todayIn(farm.timezone);
  const lots = await db.query<Omit<SeedLot, "crop" | "balance" | "state" | "movements"> & { name: string; variety: string }>(
    `SELECT l.id, l.crop_id, c.name, c.variety, c.profile->>'art' AS art, l.supplier, l.lot_number, l.unit, l.purchased_on::text AS purchased_on, l.expires_on::text AS expires_on,
            l.organic, l.treated, l.pelleted, l.notes
       FROM seed_lots l JOIN crops c ON c.id=l.crop_id AND c.farm_id=l.farm_id
      WHERE l.farm_id=$1 AND l.archived_at IS NULL ORDER BY lower(c.name), lower(c.variety), l.expires_on NULLS LAST, l.created_at`,
    [farmId],
  );
  const moves = await db.query<{ id: string; lot_id: string; moved_on: string; kind: SeedMovement["kind"]; change: number; note: string | null; batch_code: string | null; planting_id: string | null; source_key: string | null; by: string | null }>(
    `SELECT m.id, m.lot_id, m.moved_on::text AS moved_on, m.kind, m.change::float8 AS change, m.note, p.batch_code, m.planting_id, m.source_key, u.name AS by
       FROM seed_movements m LEFT JOIN plantings p ON p.id=m.planting_id AND p.farm_id=m.farm_id LEFT JOIN users u ON u.id=m.recorded_by
      WHERE m.farm_id=$1 ORDER BY m.moved_on, m.created_at LIMIT 5000`,
    [farmId],
  );
  const byLot = new Map<string, SeedMovement[]>();
  for (const m of moves.rows) {
    const list = byLot.get(m.lot_id) ?? [];
    const balance = Math.round(((list[list.length - 1]?.balance ?? 0) + m.change) * 100) / 100;
    list.push({ id: m.id, moved_on: m.moved_on, kind: m.kind, change: m.change, balance, note: m.note, batch_code: m.batch_code, planting_id: m.planting_id, auto: !!m.source_key, by: m.by });
    byLot.set(m.lot_id, list);
  }
  const rows: SeedLot[] = lots.rows.map((l) => {
    const movements = byLot.get(l.id) ?? [];
    const balance = movements[movements.length - 1]?.balance ?? 0;
    return { ...l, crop: cropLabel(l), balance, state: lotState({ expiresOn: l.expires_on, balance }, today), movements: [...movements].reverse() };
  });
  return {
    today,
    lots: rows,
    cultivars: new Set(rows.map((r) => r.crop_id)).size,
    expiring: rows.filter((r) => r.state === "expiring").length,
    expired: rows.filter((r) => r.state === "expired" && r.balance > 0).length,
  };
}

export interface LotInput {
  cropId: string;
  supplier?: string;
  lotNumber?: string;
  unit?: string;
  quantity?: string;
  purchasedOn?: string;
  expiresOn?: string;
  organic?: boolean;
  treated?: boolean;
  pelleted?: boolean;
  notes?: string;
}

const amount = (v: string | undefined, label: string) => {
  const n = Number(String(v ?? "").trim().replace(/\s/g, "").replace(",", "."));
  if (!Number.isFinite(n) || Math.abs(n) > 100_000_000) throw invalid(`${label} must be a number.`);
  return Math.round(n * 100) / 100;
};

/** A new lot, with the seeds received as its first ledger line. */
export async function addSeedLot(db: Database, userId: string, farmId: string, input: LotInput) {
  const { farm } = await assertCan(db, userId, farmId, "records.edit");
  if (!isUuid(input.cropId)) throw invalid("Choose a crop.");
  const unit = input.unit === "g" ? "g" : "seeds";
  const qty = input.quantity?.trim() ? amount(input.quantity, "Quantity") : 0;
  if (qty < 0) throw invalid("Quantity can't be less than 0.");
  const date = (v: string | undefined, label: string) => {
    const t = v?.trim() || null;
    if (t && !isIsoDate(t)) throw invalid(`${label} is not a valid date.`);
    return t;
  };
  const bought = date(input.purchasedOn, "Purchase date");
  const expires = date(input.expiresOn, "Expiry date");
  if (bought && expires && expires < bought) throw invalid("The expiry date is before the purchase date.");
  const text = (v: string | undefined, max: number) => v?.trim().slice(0, max) || null;
  return db.tx(async (q) => {
    const c = await q.query(`SELECT 1 FROM crops WHERE id=$1 AND farm_id=$2 AND archived_at IS NULL`, [input.cropId, farmId]);
    if (!c.rows.length) throw invalid("That crop is not on this farm.");
    const r = await q.query<{ id: string }>(
      `INSERT INTO seed_lots (farm_id, crop_id, supplier, lot_number, unit, purchased_on, expires_on, organic, treated, pelleted, notes, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
      [farmId, input.cropId, text(input.supplier, 120), text(input.lotNumber, 80), unit, bought, expires, !!input.organic, !!input.treated, !!input.pelleted, text(input.notes, 1000), userId],
    );
    const id = r.rows[0]!.id;
    if (qty > 0) await q.query(`INSERT INTO seed_movements (farm_id, lot_id, moved_on, kind, change, note, recorded_by) VALUES ($1,$2,$3,'purchase',$4,$5,$6)`, [farmId, id, bought ?? todayIn(farm.timezone), qty, text(input.supplier, 120), userId]);
    await audit(q, farmId, userId, "create", "seed_lot", id, { qty, unit });
    return id;
  });
}

/** Seeds received (+), a count correction (±) or seeds used by hand (−). The balance can't go below zero. */
export async function adjustSeedLot(db: Database, userId: string, farmId: string, lotId: string, input: { kind: string; change: string; movedOn?: string; note?: string }) {
  const { farm } = await assertCan(db, userId, farmId, "records.edit");
  if (!isUuid(lotId)) throw notFound("Seed lot not found.");
  const kind = input.kind === "purchase" || input.kind === "seeding" ? input.kind : "adjustment";
  let change = amount(input.change, "Amount");
  if (change === 0) throw invalid("Give an amount other than 0.");
  if (kind === "purchase") change = Math.abs(change);
  if (kind === "seeding") change = -Math.abs(change);
  const on = input.movedOn?.trim() || todayIn(farm.timezone);
  if (!isIsoDate(on)) throw invalid("Date is not valid.");
  return db.tx(async (q) => {
    const lot = await q.query(`SELECT 1 FROM seed_lots WHERE id=$1 AND farm_id=$2 AND archived_at IS NULL FOR UPDATE`, [lotId, farmId]);
    if (!lot.rows.length) throw notFound("Seed lot not found.");
    const bal = (await q.query<{ b: number }>(`SELECT COALESCE(sum(change),0)::float8 AS b FROM seed_movements WHERE farm_id=$1 AND lot_id=$2`, [farmId, lotId])).rows[0]!.b;
    if (bal + change < 0) throw invalid(`This lot only has ${bal} left.`);
    await q.query(`INSERT INTO seed_movements (farm_id, lot_id, moved_on, kind, change, note, recorded_by) VALUES ($1,$2,$3,$4,$5,$6,$7)`, [farmId, lotId, on, kind, change, input.note?.trim().slice(0, 300) || null, userId]);
    await audit(q, farmId, userId, "adjust", "seed_lot", lotId, { kind, change });
    return { balance: Math.round((bal + change) * 100) / 100 };
  });
}

export async function archiveSeedLot(db: Queryable, userId: string, farmId: string, lotId: string) {
  await assertCan(db, userId, farmId, "records.edit");
  if (!isUuid(lotId)) throw notFound("Seed lot not found.");
  const r = await db.query(`UPDATE seed_lots SET archived_at=now() WHERE id=$1 AND farm_id=$2 AND archived_at IS NULL RETURNING id`, [lotId, farmId]);
  if (!r.rows.length) throw notFound("Seed lot not found.");
  await audit(db, farmId, userId, "archive", "seed_lot", lotId);
}

const SOW_TASK = /^sched:([0-9a-f-]{36}):ms:sow$/i;

/**
 * When a "sow" task from a batch's schedule is ticked off, the seeds come out of the crop's lots
 * (soonest expiry first); reopening the task puts them back. Seeds sown = plants ÷ germination rate,
 * rounded up. Nothing happens for batches without a plant count or crops without a lot counted in seeds.
 * The caller has already checked that the user may complete the task.
 */
export async function seedsForTask(db: Queryable, farmId: string, userId: string, taskId: string, done: boolean, today: string): Promise<{ used: number; short: number } | null> {
  const key = `task:${taskId}`;
  if (!done) {
    await db.query(`DELETE FROM seed_movements WHERE farm_id=$1 AND source_key=$2`, [farmId, key]);
    return null;
  }
  const t = await db.query<{ source_key: string | null }>(`SELECT source_key FROM tasks WHERE id=$1 AND farm_id=$2`, [taskId, farmId]);
  const m = SOW_TASK.exec(t.rows[0]?.source_key ?? "");
  if (!m) return null;
  const b = await db.query<{ crop_id: string; quantity: number | null; germination_pct: number | null }>(
    `SELECT p.crop_id, p.quantity::float8 AS quantity, c.germination_pct FROM plantings p JOIN crops c ON c.id=p.crop_id AND c.farm_id=p.farm_id WHERE p.id=$1 AND p.farm_id=$2`,
    [m[1], farmId],
  );
  const batch = b.rows[0];
  if (!batch?.quantity) return null;
  const already = await db.query(`SELECT 1 FROM seed_movements WHERE farm_id=$1 AND source_key=$2 LIMIT 1`, [farmId, key]);
  if (already.rows.length) return null;
  const lots = await db.query<{ id: string; unit: "seeds" | "g"; expires_on: string | null; purchased_on: string | null; balance: number }>(
    `SELECT l.id, l.unit, l.expires_on::text AS expires_on, l.purchased_on::text AS purchased_on,
            COALESCE((SELECT sum(change) FROM seed_movements m WHERE m.lot_id=l.id AND m.farm_id=l.farm_id),0)::float8 AS balance
       FROM seed_lots l WHERE l.farm_id=$1 AND l.crop_id=$2 AND l.archived_at IS NULL`,
    [farmId, batch.crop_id],
  );
  if (!lots.rows.some((l) => l.unit === "seeds")) return null;
  const need = Math.ceil(batch.quantity / ((batch.germination_pct && batch.germination_pct > 0 ? batch.germination_pct : 80) / 100));
  const { takes, short } = allocateSeeds(lots.rows.map((l) => ({ id: l.id, unit: l.unit, balance: l.balance, expiresOn: l.expires_on, purchasedOn: l.purchased_on })), need, today);
  for (const take of takes)
    await db.query(
      `INSERT INTO seed_movements (farm_id, lot_id, moved_on, kind, change, planting_id, source_key, note, recorded_by) VALUES ($1,$2,$3,'seeding',$4,$5,$6,$7,$8)
       ON CONFLICT (farm_id, lot_id, source_key) WHERE source_key IS NOT NULL DO NOTHING`,
      [farmId, take.lotId, today, -take.amount, m[1], key, "Sowing task ticked off", userId],
    );
  return { used: need - short, short };
}
