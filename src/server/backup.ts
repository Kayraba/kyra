// Full farm backup (one JSON file) and restore into a NEW farm.
// Works between the built-in database and PostgreSQL/Supabase, so it doubles as the way
// to move a farm online. Restoring never touches existing farms.
import crypto from "node:crypto";
import type { Database, Queryable } from "./db-core";
import { assertCan, audit } from "./farms";
import { AppError, invalid } from "./errors";
import { verifyPassword } from "./auth-core";

export const BACKUP_FORMAT = "kyra-farm-backup";
export const BACKUP_VERSION = 5; // 5: posters
// 4: beds, seed lots and their ledger, note titles and photos
// 2: fertiliser products, rates on feeding steps, applications

type Row = Record<string, unknown>;
interface TableSpec {
  table: string;
  refs: Record<string, string>; // column -> table it points to (remapped on restore)
  users?: string[]; // columns pointing at users (exported as email)
}

// Parents before children.
const TABLES: TableSpec[] = [
  { table: "blocks", refs: {} },
  { table: "crops", refs: {} },
  { table: "crop_stages", refs: { crop_id: "crops" } },
  { table: "fertilisers", refs: {} },
  { table: "crop_feed_plan", refs: { crop_id: "crops", fertiliser_id: "fertilisers" } },
  { table: "plantings", refs: { crop_id: "crops", block_id: "blocks" } },
  { table: "guide_versions", refs: { crop_id: "crops", block_id: "blocks", planting_id: "plantings" }, users: ["created_by", "published_by"] },
  { table: "stage_confirmations", refs: { planting_id: "plantings", guide_version_id: "guide_versions" }, users: ["confirmed_by"] },
  { table: "customers", refs: {} },
  { table: "tasks", refs: { block_id: "blocks", planting_id: "plantings", done_guide_version_id: "guide_versions" }, users: ["assigned_to", "done_by", "created_by"] },
  { table: "harvests", refs: { planting_id: "plantings", guide_version_id: "guide_versions" }, users: ["recorded_by"] },
  { table: "field_logs", refs: { planting_id: "plantings", block_id: "blocks", guide_version_id: "guide_versions" }, users: ["recorded_by"] },
  { table: "fertiliser_applications", refs: { fertiliser_id: "fertilisers", planting_id: "plantings", block_id: "blocks", guide_version_id: "guide_versions" }, users: ["recorded_by"] },
  { table: "sales", refs: { customer_id: "customers" }, users: ["created_by"] },
  { table: "sale_lines", refs: { sale_id: "sales", crop_id: "crops", planting_id: "plantings" } },
  { table: "expenses", refs: { crop_id: "crops", planting_id: "plantings", block_id: "blocks" }, users: ["created_by"] },
  { table: "seed_lots", refs: { crop_id: "crops" }, users: ["created_by"] },
  { table: "seed_movements", refs: { lot_id: "seed_lots", planting_id: "plantings" }, users: ["recorded_by"] },
  { table: "posters", refs: {}, users: ["created_by"] },
];

const FARM_FIELDS = ["name", "location", "timezone", "area_unit", "currency", "latitude", "longitude", "settings"];

export async function exportFarm(db: Queryable, userId: string, farmId: string) {
  await assertCan(db, userId, farmId, "farm.edit");
  const farm = (await db.query<{ j: Row }>(`SELECT to_jsonb(f) AS j FROM farms f WHERE id=$1`, [farmId])).rows[0]!.j;
  const users = await db.query<{ id: string; email: string }>(`SELECT id, email FROM users`);
  const emailOf = new Map(users.rows.map((u) => [u.id, u.email]));
  const tables: Record<string, Row[]> = {};
  for (const t of TABLES) {
    const rows = (await db.query<{ j: Row }>(`SELECT to_jsonb(t) AS j FROM ${t.table} t WHERE farm_id=$1`, [farmId])).rows.map((r) => r.j);
    for (const r of rows) {
      delete r.farm_id;
      for (const c of t.users ?? []) if (r[c]) r[c] = emailOf.get(String(r[c])) ?? null;
    }
    tables[t.table] = rows;
  }
  await audit(db, farmId, userId, "export_backup", "farm", farmId);
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    farm: Object.fromEntries(FARM_FIELDS.map((k) => [k, farm[k] ?? null])),
    tables,
  };
}

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const MAX_ROWS = 200_000;

/** Restores a backup as a new farm owned by the user. All ids are new; nothing existing is changed. */
export async function restoreFarm(db: Database, userId: string, data: unknown, newName?: string): Promise<{ farmId: string; counts: Record<string, number> }> {
  const b = data as { format?: string; version?: number; farm?: Row; tables?: Record<string, unknown> };
  if (!b || b.format !== BACKUP_FORMAT || !b.farm || typeof b.tables !== "object" || !b.tables) throw invalid("This is not a Kyra farm backup file.");
  if (typeof b.version !== "number" || b.version > BACKUP_VERSION) throw invalid("This backup was made by a newer Kyra. Update Kyra first.");
  const total = TABLES.reduce((n, t) => n + (Array.isArray(b.tables![t.table]) ? (b.tables![t.table] as unknown[]).length : 0), 0);
  if (total > MAX_ROWS) throw invalid("Backup is too large to restore in one go.");
  const me = (await db.query<{ email: string }>(`SELECT email FROM users WHERE id=$1`, [userId])).rows[0];
  if (!me) throw new AppError("forbidden", "Please sign in again.");

  return db.tx(async (q) => {
    const f = b.farm!;
    const name = String(newName?.trim() || `${String(f.name ?? "Farm").slice(0, 100)} (restored)`).slice(0, 120);
    const farm = await q.query<{ id: string }>(
      `INSERT INTO farms (name, location, timezone, area_unit, currency, latitude, longitude, settings, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
      [name, f.location ?? null, f.timezone ?? "UTC", f.area_unit ?? "m2", f.currency ?? "EUR", f.latitude ?? null, f.longitude ?? null, JSON.stringify(f.settings ?? {}), userId],
    );
    const farmId = farm.rows[0]!.id;
    await q.query(`INSERT INTO memberships (farm_id, user_id, role) VALUES ($1,$2,'owner')`, [farmId, userId]);

    const idMap = new Map<string, string>(); // old id -> new id (all tables)
    const counts: Record<string, number> = {};
    for (const t of TABLES) {
      const rows = b.tables![t.table];
      if (rows === undefined) continue;
      if (!Array.isArray(rows)) throw invalid(`Backup section "${t.table}" is damaged.`);
      // Only columns that really exist in this database are written (protects against odd keys).
      const cols = new Set((await q.query<{ column_name: string }>(`SELECT column_name FROM information_schema.columns WHERE table_name=$1 AND table_schema = current_schema()`, [t.table])).rows.map((c) => c.column_name));
      for (const raw of rows as Row[]) {
        if (!raw || typeof raw !== "object" || typeof raw.id !== "string") throw invalid(`A row in "${t.table}" is damaged.`);
        const r: Row = { ...raw };
        const newId = crypto.randomUUID();
        idMap.set(String(raw.id), newId);
        r.id = newId;
        r.farm_id = farmId;
        for (const [col, target] of Object.entries(t.refs)) {
          if (r[col] === null || r[col] === undefined) continue;
          const mapped = idMap.get(String(r[col]));
          if (!mapped) throw invalid(`A row in "${t.table}" points to a missing ${target.replace(/s$/, "")}.`);
          r[col] = mapped;
        }
        // People: only the person restoring is kept; other people aren't members of the new farm.
        for (const col of t.users ?? []) r[col] = r[col] && String(r[col]).toLowerCase() === me.email ? userId : null;
        // Schedule links name a batch and a feeding step by id: point them at the new copies.
        for (const col of ["source_key", "schedule_key"]) if (typeof r[col] === "string") r[col] = (r[col] as string).replace(UUID_RE, (m) => idMap.get(m) ?? m);
        // Guide versions and stage confirmations name stages by id: point them at the new stage rows too.
        if (typeof r.stage_id === "string") r.stage_id = idMap.get(r.stage_id) ?? r.stage_id;
        if (t.table === "guide_versions" && r.stages) r.stages = JSON.parse(JSON.stringify(r.stages).replace(UUID_RE, (m) => idMap.get(m) ?? m));
        const keys = Object.keys(r).filter((k) => cols.has(k));
        await q.query(
          `INSERT INTO ${t.table} (${keys.map((k) => `"${k}"`).join(",")}) SELECT ${keys.map((k) => `"${k}"`).join(",")} FROM jsonb_populate_record(NULL::${t.table}, $1::jsonb)`,
          [JSON.stringify(Object.fromEntries(keys.map((k) => [k, r[k]])))],
        );
      }
      counts[t.table] = (rows as unknown[]).length;
    }
    await audit(q, farmId, userId, "restore_backup", "farm", farmId, counts);
    return { farmId, counts };
  });
}

/** Owner deletes a whole farm. The farm's name must be typed to confirm. */
export async function deleteFarm(db: Queryable, userId: string, farmId: string, typedName: string) {
  const { farm, role } = await assertCan(db, userId, farmId, "farm.edit");
  if (role !== "owner") throw new AppError("forbidden", "Only an owner can delete the farm.");
  if (typedName.trim() !== farm.name) throw invalid("Type the farm's name exactly to confirm.");
  await db.query(`DELETE FROM farms WHERE id=$1`, [farmId]);
}

/**
 * Deletes the user's account. Farms where they are the only member are deleted too.
 * Refused while they are the only owner of a farm that still has other members.
 */
export async function deleteAccount(db: Database, userId: string, password: string) {
  const u = await db.query<{ password_hash: string }>(`SELECT password_hash FROM users WHERE id=$1`, [userId]);
  if (!u.rows[0] || !(await verifyPassword(password, u.rows[0].password_hash))) throw invalid("Your password is not right.");
  const farms = await db.query<{ farm_id: string; name: string; role: string; members: number; owners: number }>(
    `SELECT m.farm_id, f.name, m.role,
            (SELECT count(*)::int FROM memberships x WHERE x.farm_id=m.farm_id) AS members,
            (SELECT count(*)::int FROM memberships x WHERE x.farm_id=m.farm_id AND x.role='owner') AS owners
       FROM memberships m JOIN farms f ON f.id=m.farm_id WHERE m.user_id=$1`,
    [userId],
  );
  const blocking = farms.rows.filter((f) => f.role === "owner" && f.owners === 1 && f.members > 1);
  if (blocking.length) throw invalid(`You are the only owner of ${blocking.map((f) => `"${f.name}"`).join(", ")}. Make someone else an owner there first (Team & settings).`);
  await db.tx(async (q) => {
    for (const f of farms.rows) if (f.members === 1) await q.query(`DELETE FROM farms WHERE id=$1`, [f.farm_id]);
    await q.query(`DELETE FROM users WHERE id=$1`, [userId]);
  });
}
