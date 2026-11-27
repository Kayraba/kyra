import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth";
import { getDb } from "@/server/db";
import { getAccess } from "@/server/farms";
import { listExpenses, listSales } from "@/server/finance";
import { harvestReport } from "@/server/operations";
import { farmReport, toCsv } from "@/server/reports";
import { applicationReport } from "@/server/fertiliser";
import { METHOD_LABEL } from "@/domain/fertiliser";
import { can } from "@/domain/permissions";
import { isIsoDate } from "@/domain/dates";
import { minorToDecimal } from "@/domain/money";

export async function GET(req: Request, { params }: { params: Promise<{ farmId: string }> }) {
  const { farmId } = await params;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  const db = await getDb();
  const access = await getAccess(db, user.id, farmId);
  if (!access) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const url = new URL(req.url);
  const type = url.searchParams.get("type");
  const from = isIsoDate(url.searchParams.get("from") ?? "") ? url.searchParams.get("from") : null;
  const to = isIsoDate(url.searchParams.get("to") ?? "") ? url.searchParams.get("to") : null;
  let csv: string;
  if (type === "sales" || type === "costs") {
    if (!can(access.role, "finance.view")) return NextResponse.json({ error: "Not allowed." }, { status: 403 });
    if (type === "sales") {
      const rows = await listSales(db, user.id, farmId, from, to);
      csv = toCsv(["Number", "Date", "Customer", "Items", "Currency", "Total", "Paid", "Owed", "Status"], rows.map((s) => [s.number, s.sold_on, s.customer_name, s.lines, s.currency, minorToDecimal(s.total_minor, s.currency), minorToDecimal(s.paid_minor, s.currency), minorToDecimal(s.total_minor - s.paid_minor, s.currency), s.status]));
    } else {
      const rows = await listExpenses(db, user.id, farmId, from, to);
      csv = toCsv(["Date", "Category", "Description", "Supplier", "Batch", "Crop", "Block", "Currency", "Amount"], rows.map((e) => [e.spent_on, e.category, e.description, e.supplier, e.batch_code, e.crop_name ? `${e.crop_name}${e.crop_variety ? ` — ${e.crop_variety}` : ""}` : null, e.block_name, e.currency, minorToDecimal(e.amount_minor, e.currency)]));
    }
  } else if (type === "harvests") {
    const r = await harvestReport(db, user.id, farmId, from ?? undefined, to ?? undefined);
    csv = toCsv(["Date", "Batch", "Crop", "Variety", "Quantity", "Unit", "Grade", "Notes", "Recorded by"], r.recent.map((h) => [h.harvested_on, h.batch_code, h.crop_name, h.crop_variety, h.quantity, h.unit, h.grade, h.notes, h.recorded_by_name]));
  } else if (type === "yield") {
    const r = await farmReport(db, user.id, farmId, from, to);
    csv = toCsv(["Block", "Area", "Area unit", "Hectares", "Harvest unit", "Total harvested", "Per hectare"], r.yieldByBlock.map((y) => [y.name, y.area, y.area_unit, y.hectares, y.unit, y.total, y.perHectare]));
  } else if (type === "fertiliser") {
    const r = await applicationReport(db, user.id, farmId, { from, to });
    csv = toCsv(
      ["Date", "Product", "N %", "P2O5 %", "K2O %", "Amount", "Unit", "Product kg", "N kg", "P2O5 kg", "K2O kg", "Area m2", "Area from", "Product per ha", "Per ha unit", "How", "Batch", "Crop", "Block", "Planned step", "Notes", "Recorded by"],
      r.rows.map((a) => [a.applied_on, a.product, a.analysis.n, a.analysis.p, a.analysis.k, a.amount, a.unit, a.kg, a.nutrients?.n, a.nutrients?.p, a.nutrients?.k, a.area_m2, a.area_source, a.productPerHa, a.productPerHa === null ? null : a.productUnit, METHOD_LABEL[a.method], a.batch_code, a.crop, a.block_name, a.scheduled ? "yes" : "no", a.notes, a.recorded_by_name]),
    );
  } else return NextResponse.json({ error: "Unknown export." }, { status: 400 });
  const name = `kyra-${type}-${from ?? "all"}-${to ?? "all"}.csv`;
  return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" } });
}
