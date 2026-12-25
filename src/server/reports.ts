// Farm reports from the farm's own records. All figures are sums/ratios of stored rows; no estimates.
import type { Queryable } from "./db-core";
import { assertCan } from "./farms";
import { can } from "@/domain/permissions";
import { cropLabel } from "@/domain/crops";
import { toSquareMetres, type AreaUnit } from "@/domain/geo";
import { financeSummary } from "./finance";

export async function farmReport(db: Queryable, userId: string, farmId: string, from: string | null, to: string | null) {
  const { role } = await assertCan(db, userId, farmId, "farm.view");
  const p = [farmId, from, to];

  // Yield per hectare by block, per harvest unit. Only blocks with an area count.
  const byBlock = await db.query<{ block_id: string; name: string; area: number | null; area_unit: AreaUnit; unit: string; total: number }>(
    `SELECT b.id AS block_id, b.name, b.area::float8 AS area, b.area_unit, h.unit, sum(h.quantity)::float8 AS total
       FROM harvests h JOIN plantings p ON p.id=h.planting_id AND p.farm_id=h.farm_id JOIN blocks b ON b.id=p.block_id AND b.farm_id=p.farm_id
      WHERE h.farm_id=$1 AND ($2::date IS NULL OR h.harvested_on >= $2) AND ($3::date IS NULL OR h.harvested_on <= $3)
      GROUP BY b.id, b.name, b.area, b.area_unit, h.unit ORDER BY lower(b.name), h.unit`,
    p,
  );
  const yieldByBlock = byBlock.rows.map((r) => {
    const ha = r.area && r.area > 0 ? toSquareMetres(r.area, r.area_unit) / 10_000 : null;
    return { ...r, hectares: ha, perHectare: ha ? Math.round((r.total / ha) * 100) / 100 : null };
  });

  const byCrop = await db.query<{ name: string; variety: string; unit: string; total: number; batches: number }>(
    `SELECT c.name, c.variety, h.unit, sum(h.quantity)::float8 AS total, count(DISTINCT p.id)::int AS batches
       FROM harvests h JOIN plantings p ON p.id=h.planting_id AND p.farm_id=h.farm_id JOIN crops c ON c.id=p.crop_id AND c.farm_id=p.farm_id
      WHERE h.farm_id=$1 AND ($2::date IS NULL OR h.harvested_on >= $2) AND ($3::date IS NULL OR h.harvested_on <= $3)
      GROUP BY c.name, c.variety, h.unit ORDER BY lower(c.name), h.unit`,
    p,
  );

  // Tasks due in the period: how many were done, done on time, still open.
  const tasks = await db.query<{ due: number; done: number; on_time: number; open_overdue: number }>(
    `SELECT count(*)::int AS due,
            count(*) FILTER (WHERE status='done')::int AS done,
            count(*) FILTER (WHERE status='done' AND (done_at AT TIME ZONE (SELECT timezone FROM farms WHERE id=$1))::date <= due_on)::int AS on_time,
            count(*) FILTER (WHERE status='open' AND due_on < (now() AT TIME ZONE (SELECT timezone FROM farms WHERE id=$1))::date)::int AS open_overdue
       FROM tasks WHERE farm_id=$1 AND due_on IS NOT NULL AND ($2::date IS NULL OR due_on >= $2) AND ($3::date IS NULL OR due_on <= $3)`,
    p,
  );

  const batches = await db.query<{ status: string; n: number }>(
    `SELECT status, count(*)::int AS n FROM plantings WHERE farm_id=$1 AND archived_at IS NULL AND ($2::date IS NULL OR planted_on >= $2) AND ($3::date IS NULL OR planted_on <= $3) GROUP BY status`,
    p,
  );

  return {
    yieldByBlock,
    harvestByCrop: byCrop.rows.map((r) => ({ ...r, label: cropLabel(r) })),
    tasks: tasks.rows[0]!,
    batchesByStatus: Object.fromEntries(batches.rows.map((b) => [b.status, b.n])) as Record<string, number>,
    money: can(role, "finance.view") ? await financeSummary(db, userId, farmId, from, to) : null,
  };
}

/** CSV with a UTF-8 BOM so Excel opens Turkish/accented characters correctly. Formula-like cells are neutralised. */
export function toCsv(header: string[], rows: (string | number | null | undefined)[][]): string {
  const cell = (v: string | number | null | undefined) => {
    let s = v === null || v === undefined ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`; // CSV injection guard
    return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "﻿" + [header, ...rows].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}
