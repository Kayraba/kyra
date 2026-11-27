// Farm, membership and invite services. Every function that touches farm data
// checks the caller's membership and role first — the farm id from the URL is
// never trusted on its own.
import type { Queryable } from "./db-core";
import { can, ROLES, type Permission, type Role } from "@/domain/permissions";
import { isValidTimeZone } from "@/domain/dates";
import { AppError, forbidden, invalid, notFound } from "./errors";
import { newToken, sha256 } from "./auth-core";

export interface FarmSettings {
  weather?: { frostC?: number; heatC?: number; rainMm?: number; gustKmh?: number };
  rotationYears?: number;
  photoChecks?: boolean;
}
export interface Farm {
  id: string;
  name: string;
  location: string | null;
  timezone: string;
  area_unit: "m2" | "ha" | "acre";
  currency: string;
  latitude: number | null;
  longitude: number | null;
  settings: FarmSettings;
}
const FARM_COLS = `f.id, f.name, f.location, f.timezone, f.area_unit, f.currency, f.latitude, f.longitude, f.settings`;
export interface FarmAccess {
  farm: Farm;
  role: Role;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: unknown): s is string => typeof s === "string" && UUID.test(s);

export async function getAccess(db: Queryable, userId: string, farmId: string): Promise<FarmAccess | null> {
  if (!isUuid(farmId)) return null;
  const r = await db.query<Farm & { role: Role }>(
    `SELECT ${FARM_COLS}, m.role
       FROM farms f JOIN memberships m ON m.farm_id = f.id
      WHERE f.id = $1 AND m.user_id = $2`,
    [farmId, userId],
  );
  const row = r.rows[0];
  if (!row) return null;
  const { role, ...farm } = row;
  return { farm, role };
}

/** Throws unless the user is a member with the given permission. Non-members get "not found" (no existence leak). */
export async function assertCan(db: Queryable, userId: string, farmId: string, perm: Permission): Promise<FarmAccess> {
  const a = await getAccess(db, userId, farmId);
  if (!a) throw notFound("Farm not found, or you are not a member of it.");
  if (!can(a.role, perm)) throw forbidden();
  return a;
}

export async function audit(db: Queryable, farmId: string | null, actorId: string | null, action: string, entity: string, entityId?: string | null, detail?: unknown) {
  await db.query(`INSERT INTO audit_events (farm_id, actor_id, action, entity, entity_id, detail) VALUES ($1,$2,$3,$4,$5,$6)`, [
    farmId,
    actorId,
    action,
    entity,
    entityId ?? null,
    detail === undefined ? null : JSON.stringify(detail),
  ]);
}

export async function listFarms(db: Queryable, userId: string) {
  const r = await db.query<Farm & { role: Role; members: number; batches: number }>(
    `SELECT ${FARM_COLS}, m.role,
            (SELECT count(*)::int FROM memberships mm WHERE mm.farm_id = f.id) AS members,
            (SELECT count(*)::int FROM plantings p WHERE p.farm_id = f.id AND p.archived_at IS NULL) AS batches
       FROM farms f JOIN memberships m ON m.farm_id = f.id
      WHERE m.user_id = $1 ORDER BY f.created_at`,
    [userId],
  );
  return r.rows;
}

export interface FarmInput {
  name: string;
  location?: string;
  timezone?: string;
  areaUnit?: string;
  currency?: string;
}

function checkFarm(input: FarmInput) {
  const name = input.name.trim();
  if (!name || name.length > 120) throw invalid("Please give the farm a name (up to 120 characters).");
  const timezone = (input.timezone || "UTC").trim();
  if (!isValidTimeZone(timezone)) throw invalid("Unknown time zone.");
  const areaUnit = input.areaUnit || "m2";
  if (!["m2", "ha", "acre"].includes(areaUnit)) throw invalid("Area unit must be m2, ha or acre.");
  const location = input.location?.trim().slice(0, 200) || null;
  const currency = (input.currency || "EUR").trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) throw invalid("Currency must be a 3-letter code like TRY, EUR or USD.");
  const known = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("currency");
  if (known && !known.includes(currency)) throw invalid("Unknown currency code.");
  return { name, timezone, areaUnit, location, currency };
}

export async function createFarm(db: { tx: <T>(fn: (q: Queryable) => Promise<T>) => Promise<T> }, userId: string, input: FarmInput): Promise<Farm> {
  const f = checkFarm(input);
  return db.tx(async (q) => {
    const r = await q.query<Farm>(
      `INSERT INTO farms (name, location, timezone, area_unit, currency, created_by) VALUES ($1,$2,$3,$4,$5,$6)
       RETURNING id, name, location, timezone, area_unit, currency, latitude, longitude, settings`,
      [f.name, f.location, f.timezone, f.areaUnit, f.currency, userId],
    );
    const farm = r.rows[0]!;
    await q.query(`INSERT INTO memberships (farm_id, user_id, role) VALUES ($1,$2,'owner')`, [farm.id, userId]);
    await audit(q, farm.id, userId, "create", "farm", farm.id);
    return farm;
  });
}

export async function updateFarm(db: Queryable, userId: string, farmId: string, input: FarmInput) {
  await assertCan(db, userId, farmId, "farm.edit");
  const f = checkFarm(input);
  await db.query(`UPDATE farms SET name=$2, location=$3, timezone=$4, area_unit=$5, currency=$6, updated_at=now() WHERE id=$1`, [farmId, f.name, f.location, f.timezone, f.areaUnit, f.currency]);
  await audit(db, farmId, userId, "update", "farm", farmId);
}

/** Owner-editable: farm coordinates (for weather), alert thresholds, rotation gap and feature switches. */
export async function updateFarmOptions(
  db: Queryable,
  userId: string,
  farmId: string,
  input: { latitude?: string; longitude?: string; frostC?: string; heatC?: string; rainMm?: string; gustKmh?: string; rotationYears?: string; photoChecks?: boolean },
) {
  await assertCan(db, userId, farmId, "farm.edit");
  const coord = (v: string | undefined, min: number, max: number, label: string) => {
    if (v === undefined || v.trim() === "") return null;
    const n = Number(v.trim().replace(",", "."));
    if (!Number.isFinite(n) || n < min || n > max) throw invalid(`${label} must be a number between ${min} and ${max}.`);
    return Math.round(n * 1e6) / 1e6;
  };
  const lat = coord(input.latitude, -90, 90, "Latitude");
  const lon = coord(input.longitude, -180, 180, "Longitude");
  if ((lat === null) !== (lon === null)) throw invalid("Enter both latitude and longitude, or neither.");
  const num = (v: string | undefined, min: number, max: number, label: string) => {
    if (v === undefined || v.trim() === "") return undefined;
    const n = Number(v.trim().replace(",", "."));
    if (!Number.isFinite(n) || n < min || n > max) throw invalid(`${label} must be between ${min} and ${max}.`);
    return n;
  };
  const rot = num(input.rotationYears, 0, 10, "Rotation gap");
  if (rot !== undefined && !Number.isInteger(rot)) throw invalid("Rotation gap must be a whole number of years.");
  const settings: FarmSettings = {
    weather: { frostC: num(input.frostC, -30, 15, "Frost alert"), heatC: num(input.heatC, 15, 60, "Heat alert"), rainMm: num(input.rainMm, 1, 500, "Rain alert"), gustKmh: num(input.gustKmh, 10, 250, "Wind alert") },
    rotationYears: rot ?? 0,
    photoChecks: input.photoChecks !== false,
  };
  await db.query(`UPDATE farms SET latitude=$2, longitude=$3, settings=$4, updated_at=now() WHERE id=$1`, [farmId, lat, lon, JSON.stringify(settings)]);
  await audit(db, farmId, userId, "update_options", "farm", farmId);
}

export async function listMembers(db: Queryable, userId: string, farmId: string) {
  await assertCan(db, userId, farmId, "farm.view");
  const r = await db.query<{ user_id: string; name: string; email: string; role: Role; created_at: string }>(
    `SELECT u.id AS user_id, u.name, u.email, m.role, m.created_at
       FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.farm_id = $1
      ORDER BY array_position(ARRAY['owner','manager','worker','viewer'], m.role), u.name`,
    [farmId],
  );
  return r.rows;
}

async function ownerCount(q: Queryable, farmId: string) {
  const r = await q.query<{ n: number }>(`SELECT count(*)::int AS n FROM memberships WHERE farm_id=$1 AND role='owner'`, [farmId]);
  return r.rows[0]!.n;
}

export async function changeRole(db: Queryable, userId: string, farmId: string, memberId: string, role: string) {
  await assertCan(db, userId, farmId, "members.manage");
  if (!(ROLES as readonly string[]).includes(role)) throw invalid("Unknown role.");
  const cur = await db.query<{ role: Role }>(`SELECT role FROM memberships WHERE farm_id=$1 AND user_id=$2`, [farmId, memberId]);
  if (!cur.rows[0]) throw notFound("That person is not on this farm.");
  if (cur.rows[0].role === "owner" && role !== "owner" && (await ownerCount(db, farmId)) <= 1)
    throw invalid("A farm must always have at least one owner. Make someone else an owner first.");
  await db.query(`UPDATE memberships SET role=$3 WHERE farm_id=$1 AND user_id=$2`, [farmId, memberId, role]);
  await audit(db, farmId, userId, "change_role", "membership", memberId, { role });
}

export async function removeMember(db: Queryable, userId: string, farmId: string, memberId: string) {
  const self = memberId === userId;
  if (!self) await assertCan(db, userId, farmId, "members.manage");
  else if (!(await getAccess(db, userId, farmId))) throw notFound();
  const cur = await db.query<{ role: Role }>(`SELECT role FROM memberships WHERE farm_id=$1 AND user_id=$2`, [farmId, memberId]);
  if (!cur.rows[0]) throw notFound("That person is not on this farm.");
  if (cur.rows[0].role === "owner" && (await ownerCount(db, farmId)) <= 1) throw invalid("The last owner cannot leave or be removed.");
  await db.query(`DELETE FROM memberships WHERE farm_id=$1 AND user_id=$2`, [farmId, memberId]);
  await audit(db, farmId, userId, self ? "leave" : "remove_member", "membership", memberId);
}

export async function createInvite(db: Queryable, userId: string, farmId: string, role: string, note?: string) {
  await assertCan(db, userId, farmId, "members.manage");
  if (!["manager", "worker", "viewer"].includes(role)) throw invalid("Invites can be for manager, worker or viewer.");
  const token = newToken();
  const r = await db.query<{ id: string; expires_at: string }>(
    `INSERT INTO invites (farm_id, token_hash, role, note, created_by, expires_at) VALUES ($1,$2,$3,$4,$5, now() + interval '7 days') RETURNING id, expires_at`,
    [farmId, sha256(token), role, note?.trim().slice(0, 120) || null, userId],
  );
  await audit(db, farmId, userId, "create", "invite", r.rows[0]!.id, { role });
  return { token, ...r.rows[0]! };
}

export async function listInvites(db: Queryable, userId: string, farmId: string) {
  await assertCan(db, userId, farmId, "members.manage");
  const r = await db.query<{ id: string; role: Role; note: string | null; expires_at: string; created_at: string }>(
    `SELECT id, role, note, expires_at, created_at FROM invites
      WHERE farm_id=$1 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > now() ORDER BY created_at DESC`,
    [farmId],
  );
  return r.rows;
}

export async function revokeInvite(db: Queryable, userId: string, farmId: string, inviteId: string) {
  await assertCan(db, userId, farmId, "members.manage");
  if (!isUuid(inviteId)) throw notFound();
  await db.query(`UPDATE invites SET revoked_at = now() WHERE id=$1 AND farm_id=$2 AND accepted_at IS NULL`, [inviteId, farmId]);
  await audit(db, farmId, userId, "revoke", "invite", inviteId);
}

export async function peekInvite(db: Queryable, token: string) {
  const r = await db.query<{ id: string; farm_id: string; farm_name: string; role: Role }>(
    `SELECT i.id, i.farm_id, f.name AS farm_name, i.role FROM invites i JOIN farms f ON f.id = i.farm_id
      WHERE i.token_hash=$1 AND i.accepted_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > now()`,
    [sha256(token)],
  );
  return r.rows[0] ?? null;
}

export async function acceptInvite(db: { tx: <T>(fn: (q: Queryable) => Promise<T>) => Promise<T> }, userId: string, token: string): Promise<string> {
  return db.tx(async (q) => {
    const r = await q.query<{ id: string; farm_id: string; role: Role }>(
      `UPDATE invites SET accepted_at = now(), accepted_by = $2
        WHERE token_hash=$1 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > now()
        RETURNING id, farm_id, role`,
      [sha256(token), userId],
    );
    const inv = r.rows[0];
    if (!inv) throw new AppError("not_found", "This invite link has expired, was already used, or was cancelled. Ask for a new one.");
    // Existing members keep their (possibly higher) role.
    await q.query(`INSERT INTO memberships (farm_id, user_id, role) VALUES ($1,$2,$3) ON CONFLICT (farm_id, user_id) DO NOTHING`, [inv.farm_id, userId, inv.role]);
    await audit(q, inv.farm_id, userId, "accept", "invite", inv.id);
    return inv.farm_id;
  });
}
