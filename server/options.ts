import type { Queryable } from "./db-core";
import { cropLabel } from "@/domain/crops";

/** Dropdown options for forms. Caller must already have checked farm access. */
export async function farmOptions(db: Queryable, farmId: string) {
  const [members, batches, blocks, crops] = await Promise.all([
    db.query<{ id: string; name: string; role: string }>(`SELECT u.id, u.name, m.role FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.farm_id=$1 ORDER BY u.name`, [farmId]),
    db.query<{ id: string; batch_code: string; name: string; variety: string; status: string }>(
      `SELECT p.id, p.batch_code, c.name, c.variety, p.status FROM plantings p JOIN crops c ON c.id=p.crop_id AND c.farm_id=p.farm_id
        WHERE p.farm_id=$1 AND p.archived_at IS NULL ORDER BY (p.status IN ('finished','failed')), lower(p.batch_code)`,
      [farmId],
    ),
    db.query<{ id: string; name: string }>(`SELECT id, name FROM blocks WHERE farm_id=$1 AND archived_at IS NULL ORDER BY lower(name)`, [farmId]),
    db.query<{ id: string; name: string; variety: string; family: string | null }>(`SELECT id, name, variety, family FROM crops WHERE farm_id=$1 AND archived_at IS NULL ORDER BY lower(name), lower(variety)`, [farmId]),
  ]);
  return {
    members: members.rows.map((m) => ({ id: m.id, label: `${m.name} (${m.role})` })),
    batches: batches.rows.map((b) => ({ id: b.id, label: `${b.batch_code} · ${cropLabel(b)}${b.status === "finished" || b.status === "failed" ? ` (${b.status})` : ""}` })),
    blocks: blocks.rows.map((b) => ({ id: b.id, label: b.name })),
    crops: crops.rows.map((c) => ({ id: c.id, label: cropLabel(c), family: c.family })),
  };
}
