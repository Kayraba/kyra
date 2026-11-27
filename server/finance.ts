// Sales, payments, customers and expenses. All amounts are integer minor units in the farm's currency.
import type { Database, Queryable } from "./db-core";
import { assertCan, audit, isUuid } from "./farms";
import { AppError, invalid, notFound } from "./errors";
import { isIsoDate } from "@/domain/dates";
import { lineTotal, parseMoney } from "@/domain/money";
import { cropLabel } from "@/domain/crops";

const n = (v: unknown) => Number(v ?? 0); // bigint sums come back as strings; all values are < 2^53

// ---------- Customers ----------

export async function listCustomers(db: Queryable, userId: string, farmId: string) {
  await assertCan(db, userId, farmId, "farm.view");
  const r = await db.query<{ id: string; name: string; contact: string | null; notes: string | null; sales: number; outstanding_minor: string }>(
    `SELECT c.id, c.name, c.contact, c.notes,
            (SELECT count(*)::int FROM sales s WHERE s.customer_id=c.id AND s.farm_id=c.farm_id AND s.status='open') AS sales,
            (SELECT COALESCE(sum(s.total_minor - s.paid_minor),0) FROM sales s WHERE s.customer_id=c.id AND s.farm_id=c.farm_id AND s.status='open') AS outstanding_minor
       FROM customers c WHERE c.farm_id=$1 AND c.archived_at IS NULL ORDER BY lower(c.name)`,
    [farmId],
  );
  return r.rows.map((c) => ({ ...c, outstanding_minor: n(c.outstanding_minor) }));
}

export async function createCustomer(db: Queryable, userId: string, farmId: string, input: { name: string; contact?: string; notes?: string }) {
  await assertCan(db, userId, farmId, "finance.edit");
  const name = input.name.trim();
  if (!name || name.length > 160) throw invalid("Give the customer a name.");
  const dup = await db.query(`SELECT 1 FROM customers WHERE farm_id=$1 AND lower(name)=lower($2) AND archived_at IS NULL`, [farmId, name]);
  if (dup.rows.length) throw new AppError("conflict", "A customer with this name already exists.");
  const r = await db.query<{ id: string }>(`INSERT INTO customers (farm_id, name, contact, notes) VALUES ($1,$2,$3,$4) RETURNING id`, [
    farmId,
    name,
    input.contact?.trim().slice(0, 200) || null,
    input.notes?.trim().slice(0, 2000) || null,
  ]);
  await audit(db, farmId, userId, "create", "customer", r.rows[0]!.id);
  return r.rows[0]!.id;
}

// ---------- Sales ----------

export interface SaleLineInput {
  description: string;
  cropId?: string;
  plantingId?: string;
  quantity: string;
  unit: string;
  unitPrice: string; // as typed, in the farm currency
}
export interface SaleInput {
  soldOn: string;
  customerId?: string;
  notes?: string;
  paid?: string; // amount already received
  lines: SaleLineInput[];
  idempotencyKey?: string;
}

export async function createSale(db: Database, userId: string, farmId: string, input: SaleInput): Promise<{ id: string; number: number; created: boolean }> {
  const { farm } = await assertCan(db, userId, farmId, "finance.edit");
  const cur = farm.currency;
  if (!isIsoDate(input.soldOn)) throw invalid("Sale date is not valid.");
  const lines = input.lines.filter((l) => l.description.trim() || l.quantity.trim() || l.unitPrice.trim() || l.cropId);
  if (!lines.length) throw invalid("Add at least one line.");
  if (lines.length > 100) throw invalid("Up to 100 lines per sale.");
  const clean = lines.map((l, i) => {
    const qty = l.quantity.trim().replace(",", ".");
    if (!/^\d+(\.\d{1,3})?$/.test(qty) || Number(qty) <= 0) throw invalid(`Line ${i + 1}: quantity must be more than 0 (up to 3 decimals).`);
    const price = parseMoney(l.unitPrice, cur);
    if (price === null) throw invalid(`Line ${i + 1}: price is not a valid amount in ${cur}.`);
    const unit = l.unit.trim();
    if (!unit || unit.length > 30) throw invalid(`Line ${i + 1}: give a unit, e.g. kg.`);
    const cropId = l.cropId?.trim() || null;
    const plantingId = l.plantingId?.trim() || null;
    if ((cropId && !isUuid(cropId)) || (plantingId && !isUuid(plantingId))) throw invalid(`Line ${i + 1}: invalid selection.`);
    return { description: l.description.trim().slice(0, 200), cropId, plantingId, qty, unit, price, total: lineTotal(qty, price) };
  });
  const total = clean.reduce((s, l) => s + l.total, 0);
  if (!Number.isSafeInteger(total)) throw invalid("Sale total is too large.");
  const paid = input.paid?.trim() ? parseMoney(input.paid, cur) : 0;
  if (paid === null) throw invalid(`Amount paid is not a valid amount in ${cur}.`);
  if (paid > total) throw invalid("Amount paid can't be more than the sale total.");
  const customerId = input.customerId?.trim() || null;
  if (customerId && !isUuid(customerId)) throw invalid("Invalid customer.");
  const key = input.idempotencyKey?.slice(0, 80) || null;

  return db.tx(async (q) => {
    if (key) {
      const existing = await q.query<{ id: string; number: number }>(`SELECT id, number FROM sales WHERE farm_id=$1 AND idempotency_key=$2`, [farmId, key]);
      if (existing.rows[0]) return { ...existing.rows[0], created: false };
    }
    // Lock the farm row so sale numbers are allocated one at a time.
    await q.query(`SELECT 1 FROM farms WHERE id=$1 FOR UPDATE`, [farmId]);
    const next = await q.query<{ n: number }>(`SELECT COALESCE(max(number),0)+1 AS n FROM sales WHERE farm_id=$1`, [farmId]);
    for (const l of clean) {
      // Fill a missing description from the crop/batch, and keep crop + batch consistent.
      if (l.plantingId) {
        const p = await q.query<{ crop_id: string; batch_code: string; name: string; variety: string }>(
          `SELECT p.crop_id, p.batch_code, c.name, c.variety FROM plantings p JOIN crops c ON c.id=p.crop_id AND c.farm_id=p.farm_id WHERE p.id=$1 AND p.farm_id=$2`,
          [l.plantingId, farmId],
        );
        if (!p.rows[0]) throw invalid("A line refers to a batch that is not on this farm.");
        l.cropId = p.rows[0].crop_id;
        if (!l.description) l.description = `${cropLabel(p.rows[0])} (${p.rows[0].batch_code})`;
      } else if (l.cropId) {
        const c = await q.query<{ name: string; variety: string }>(`SELECT name, variety FROM crops WHERE id=$1 AND farm_id=$2`, [l.cropId, farmId]);
        if (!c.rows[0]) throw invalid("A line refers to a crop that is not on this farm.");
        if (!l.description) l.description = cropLabel(c.rows[0]);
      }
      if (!l.description) throw invalid("Each line needs a description or a crop.");
    }
    if (customerId) {
      const c = await q.query(`SELECT 1 FROM customers WHERE id=$1 AND farm_id=$2`, [customerId, farmId]);
      if (!c.rows.length) throw invalid("That customer is not on this farm.");
    }
    const s = await q.query<{ id: string; number: number }>(
      `INSERT INTO sales (farm_id, number, customer_id, sold_on, currency, total_minor, paid_minor, notes, idempotency_key, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id, number`,
      [farmId, next.rows[0]!.n, customerId, input.soldOn, cur, total, paid, input.notes?.trim().slice(0, 2000) || null, key, userId],
    );
    const sale = s.rows[0]!;
    for (const [i, l] of clean.entries()) {
      await q.query(
        `INSERT INTO sale_lines (farm_id, sale_id, position, crop_id, planting_id, description, quantity, unit, unit_price_minor, line_total_minor)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [farmId, sale.id, i, l.cropId, l.plantingId, l.description, l.qty, l.unit, l.price, l.total],
      );
    }
    await audit(q, farmId, userId, "create", "sale", sale.id, { total_minor: total, currency: cur });
    return { ...sale, created: true };
  });
}

/** Record a payment received (adds to what has been paid; can't exceed the total). */
export async function recordPayment(db: Queryable, userId: string, farmId: string, saleId: string, amount: string) {
  const { farm } = await assertCan(db, userId, farmId, "finance.edit");
  if (!isUuid(saleId)) throw notFound("Sale not found.");
  const minor = parseMoney(amount, farm.currency);
  if (!minor) throw invalid(`Enter the amount received in ${farm.currency}.`);
  const r = await db.query<{ id: string }>(
    `UPDATE sales SET paid_minor = paid_minor + $3, updated_at = now()
      WHERE id=$1 AND farm_id=$2 AND status='open' AND paid_minor + $3 <= total_minor RETURNING id`,
    [saleId, farmId, minor],
  );
  if (!r.rows.length) throw invalid("That is more than what is still owed (or the sale is cancelled).");
  await audit(db, farmId, userId, "payment", "sale", saleId, { amount_minor: minor });
}

export async function cancelSale(db: Queryable, userId: string, farmId: string, saleId: string) {
  await assertCan(db, userId, farmId, "finance.edit");
  if (!isUuid(saleId)) throw notFound("Sale not found.");
  await db.query(`UPDATE sales SET status='cancelled', updated_at=now() WHERE id=$1 AND farm_id=$2`, [saleId, farmId]);
  await audit(db, farmId, userId, "cancel", "sale", saleId);
}

export async function listSales(db: Queryable, userId: string, farmId: string, from?: string | null, to?: string | null) {
  await assertCan(db, userId, farmId, "finance.view");
  const r = await db.query<{ id: string; number: number; sold_on: string; customer_name: string | null; total_minor: string; paid_minor: string; status: string; currency: string; notes: string | null; lines: string }>(
    `SELECT s.id, s.number, s.sold_on::text AS sold_on, c.name AS customer_name, s.total_minor, s.paid_minor, s.status, s.currency, s.notes,
            (SELECT string_agg(l.description || ' × ' || trim(trailing '.' from trim(trailing '0' from l.quantity::text)) || ' ' || l.unit, '; ' ORDER BY l.position) FROM sale_lines l WHERE l.sale_id=s.id) AS lines
       FROM sales s LEFT JOIN customers c ON c.id=s.customer_id AND c.farm_id=s.farm_id
      WHERE s.farm_id=$1 AND ($2::date IS NULL OR s.sold_on >= $2) AND ($3::date IS NULL OR s.sold_on <= $3)
      ORDER BY s.sold_on DESC, s.number DESC LIMIT 1000`,
    [farmId, from ?? null, to ?? null],
  );
  return r.rows.map((s) => ({ ...s, total_minor: n(s.total_minor), paid_minor: n(s.paid_minor) }));
}

export async function getSale(db: Queryable, userId: string, farmId: string, saleId: string) {
  const { farm } = await assertCan(db, userId, farmId, "finance.view");
  if (!isUuid(saleId)) throw notFound("Sale not found.");
  const s = await db.query<{ id: string; number: number; sold_on: string; customer_name: string | null; customer_contact: string | null; total_minor: string; paid_minor: string; status: string; currency: string; notes: string | null }>(
    `SELECT s.id, s.number, s.sold_on::text AS sold_on, c.name AS customer_name, c.contact AS customer_contact, s.total_minor, s.paid_minor, s.status, s.currency, s.notes
       FROM sales s LEFT JOIN customers c ON c.id=s.customer_id AND c.farm_id=s.farm_id WHERE s.id=$1 AND s.farm_id=$2`,
    [saleId, farmId],
  );
  if (!s.rows[0]) throw notFound("Sale not found.");
  const lines = await db.query<{ description: string; quantity: number; unit: string; unit_price_minor: string; line_total_minor: string; batch_code: string | null }>(
    `SELECT l.description, l.quantity::float8 AS quantity, l.unit, l.unit_price_minor, l.line_total_minor, p.batch_code
       FROM sale_lines l LEFT JOIN plantings p ON p.id=l.planting_id AND p.farm_id=l.farm_id WHERE l.sale_id=$1 AND l.farm_id=$2 ORDER BY l.position`,
    [saleId, farmId],
  );
  const sale = s.rows[0];
  return {
    farm,
    sale: { ...sale, total_minor: n(sale.total_minor), paid_minor: n(sale.paid_minor) },
    lines: lines.rows.map((l) => ({ ...l, unit_price_minor: n(l.unit_price_minor), line_total_minor: n(l.line_total_minor) })),
  };
}

// ---------- Expenses ----------

export const EXPENSE_CATEGORIES = ["Seeds & plants", "Fertiliser", "Crop protection", "Fuel", "Labour", "Water & irrigation", "Machinery & repairs", "Packaging", "Transport", "Rent & land", "Utilities", "Other"];

export interface ExpenseInput {
  spentOn: string;
  category: string;
  description: string;
  supplier?: string;
  amount: string;
  cropId?: string;
  plantingId?: string;
  blockId?: string;
  idempotencyKey?: string;
}

export async function createExpense(db: Queryable, userId: string, farmId: string, e: ExpenseInput) {
  const { farm } = await assertCan(db, userId, farmId, "finance.edit");
  if (!isIsoDate(e.spentOn)) throw invalid("Date is not valid.");
  const category = e.category.trim();
  if (!category || category.length > 60) throw invalid("Choose a category.");
  const description = e.description.trim();
  if (!description || description.length > 200) throw invalid("Describe what it was for.");
  const amount = parseMoney(e.amount, farm.currency);
  if (!amount) throw invalid(`Enter the amount in ${farm.currency}.`);
  const ids = [e.cropId, e.plantingId, e.blockId].map((x) => x?.trim() || null);
  if (ids.some((x) => x && !isUuid(x))) throw invalid("Invalid selection.");
  const plantingId = ids[1];
  let cropId = ids[0];
  let blockId = ids[2];
  if (plantingId) {
    const p = await db.query<{ crop_id: string; block_id: string | null }>(`SELECT crop_id, block_id FROM plantings WHERE id=$1 AND farm_id=$2`, [plantingId, farmId]);
    if (!p.rows[0]) throw invalid("That batch is not on this farm.");
    cropId = p.rows[0].crop_id;
    blockId ??= p.rows[0].block_id;
  }
  try {
    const r = await db.query<{ id: string }>(
      `INSERT INTO expenses (farm_id, spent_on, category, description, supplier, currency, amount_minor, crop_id, planting_id, block_id, idempotency_key, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
       ON CONFLICT (farm_id, idempotency_key) WHERE idempotency_key IS NOT NULL DO NOTHING RETURNING id`,
      [farmId, e.spentOn, category, description, e.supplier?.trim().slice(0, 120) || null, farm.currency, amount, cropId, plantingId, blockId, e.idempotencyKey?.slice(0, 80) || null, userId],
    );
    if (r.rows[0]) await audit(db, farmId, userId, "create", "expense", r.rows[0].id, { amount_minor: amount });
    return { created: !!r.rows[0] };
  } catch (err) {
    if (String((err as Error).message).includes("foreign key")) throw invalid("That crop or block is not on this farm.");
    throw err;
  }
}

export async function deleteExpense(db: Queryable, userId: string, farmId: string, id: string) {
  await assertCan(db, userId, farmId, "finance.edit");
  if (!isUuid(id)) throw notFound();
  await db.query(`DELETE FROM expenses WHERE id=$1 AND farm_id=$2`, [id, farmId]);
  await audit(db, farmId, userId, "delete", "expense", id);
}

export async function listExpenses(db: Queryable, userId: string, farmId: string, from?: string | null, to?: string | null) {
  await assertCan(db, userId, farmId, "finance.view");
  const r = await db.query<{ id: string; spent_on: string; category: string; description: string; supplier: string | null; amount_minor: string; currency: string; crop_name: string | null; crop_variety: string | null; batch_code: string | null; block_name: string | null }>(
    `SELECT e.id, e.spent_on::text AS spent_on, e.category, e.description, e.supplier, e.amount_minor, e.currency,
            c.name AS crop_name, c.variety AS crop_variety, p.batch_code, b.name AS block_name
       FROM expenses e
       LEFT JOIN crops c ON c.id=e.crop_id AND c.farm_id=e.farm_id
       LEFT JOIN plantings p ON p.id=e.planting_id AND p.farm_id=e.farm_id
       LEFT JOIN blocks b ON b.id=e.block_id AND b.farm_id=e.farm_id
      WHERE e.farm_id=$1 AND ($2::date IS NULL OR e.spent_on >= $2) AND ($3::date IS NULL OR e.spent_on <= $3)
      ORDER BY e.spent_on DESC, e.created_at DESC LIMIT 2000`,
    [farmId, from ?? null, to ?? null],
  );
  return r.rows.map((e) => ({ ...e, amount_minor: n(e.amount_minor) }));
}

// ---------- Summary ----------

/**
 * Money summary for a period. Revenue = open (not cancelled) sales by sale date.
 * Margin per crop = revenue lines for that crop − expenses allocated to that crop (directly or via a batch).
 * Unallocated expenses are shown separately and NOT spread over crops (that would invent precision).
 */
export async function financeSummary(db: Queryable, userId: string, farmId: string, from?: string | null, to?: string | null) {
  const { farm } = await assertCan(db, userId, farmId, "finance.view");
  const p = [farmId, from ?? null, to ?? null, farm.currency];
  const totals = await db.query<{ revenue: string; collected: string; expenses: string; other_currency: number }>(
    `SELECT (SELECT COALESCE(sum(total_minor),0) FROM sales WHERE farm_id=$1 AND status='open' AND currency=$4 AND ($2::date IS NULL OR sold_on >= $2) AND ($3::date IS NULL OR sold_on <= $3)) AS revenue,
            (SELECT COALESCE(sum(paid_minor),0) FROM sales WHERE farm_id=$1 AND status='open' AND currency=$4 AND ($2::date IS NULL OR sold_on >= $2) AND ($3::date IS NULL OR sold_on <= $3)) AS collected,
            (SELECT COALESCE(sum(amount_minor),0) FROM expenses WHERE farm_id=$1 AND currency=$4 AND ($2::date IS NULL OR spent_on >= $2) AND ($3::date IS NULL OR spent_on <= $3)) AS expenses,
            ((SELECT count(*) FROM sales WHERE farm_id=$1 AND currency<>$4) + (SELECT count(*) FROM expenses WHERE farm_id=$1 AND currency<>$4))::int AS other_currency`,
    p,
  );
  const byCrop = await db.query<{ crop_id: string | null; name: string | null; variety: string | null; revenue: string; costs: string }>(
    `SELECT x.crop_id, c.name, c.variety, sum(x.revenue) AS revenue, sum(x.costs) AS costs
       FROM (
         SELECT l.crop_id, l.line_total_minor AS revenue, 0::bigint AS costs
           FROM sale_lines l JOIN sales s ON s.id=l.sale_id AND s.farm_id=l.farm_id
          WHERE l.farm_id=$1 AND s.status='open' AND s.currency=$4 AND ($2::date IS NULL OR s.sold_on >= $2) AND ($3::date IS NULL OR s.sold_on <= $3)
         UNION ALL
         SELECT e.crop_id, 0::bigint, e.amount_minor
           FROM expenses e
          WHERE e.farm_id=$1 AND e.currency=$4 AND ($2::date IS NULL OR e.spent_on >= $2) AND ($3::date IS NULL OR e.spent_on <= $3)
       ) x
       LEFT JOIN crops c ON c.id = x.crop_id AND c.farm_id=$1
      GROUP BY x.crop_id, c.name, c.variety
      ORDER BY (x.crop_id IS NULL), lower(c.name), lower(c.variety)`,
    p,
  );
  const byCategory = await db.query<{ category: string; total: string }>(
    `SELECT category, sum(amount_minor) AS total FROM expenses WHERE farm_id=$1 AND currency=$4 AND ($2::date IS NULL OR spent_on >= $2) AND ($3::date IS NULL OR spent_on <= $3)
      GROUP BY category ORDER BY sum(amount_minor) DESC`,
    p,
  );
  const t = totals.rows[0]!;
  const revenue = n(t.revenue);
  const collected = n(t.collected);
  const expenses = n(t.expenses);
  return {
    currency: farm.currency,
    revenue,
    collected,
    outstanding: revenue - collected,
    expenses,
    net: revenue - expenses,
    otherCurrencyRecords: t.other_currency,
    byCrop: byCrop.rows.map((r) => ({
      cropId: r.crop_id,
      label: r.crop_id ? cropLabel({ name: r.name ?? "?", variety: r.variety }) : "Not linked to a crop",
      revenue: n(r.revenue),
      costs: n(r.costs),
      margin: n(r.revenue) - n(r.costs),
    })),
    byCategory: byCategory.rows.map((r) => ({ category: r.category, total: n(r.total) })),
  };
}
