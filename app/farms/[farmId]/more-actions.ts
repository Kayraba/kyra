"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/server/auth";
import { getDb } from "@/server/db";
import { userMessage } from "@/server/errors";
import { updateFarmOptions } from "@/server/farms";
import { cancelSale, createCustomer, createExpense, createSale, deleteExpense, recordPayment, type SaleInput } from "@/server/finance";
import { importGeoJson, saveBoundary, suggestBlocks } from "@/server/planning";
import { getWeather } from "@/server/weather";

export type Result = { ok?: string; error?: string; data?: unknown } | undefined;

async function run(farmId: string, fn: (db: Awaited<ReturnType<typeof getDb>>, uid: string) => Promise<unknown>, ok: string, path = "layout"): Promise<Result> {
  const user = await requireUser();
  let data: unknown;
  try {
    data = await fn(await getDb(), user.id);
  } catch (e) {
    return { error: userMessage(e) };
  }
  if (path === "layout") revalidatePath(`/farms/${farmId}`, "layout");
  return { ok, data };
}

export async function saveFarmOptionsAction(farmId: string, _: Result, form: FormData): Promise<Result> {
  const g = (k: string) => String(form.get(k) ?? "");
  return run(
    farmId,
    (db, uid) =>
      updateFarmOptions(db, uid, farmId, {
        latitude: g("latitude"),
        longitude: g("longitude"),
        frostC: g("frostC"),
        heatC: g("heatC"),
        rainMm: g("rainMm"),
        gustKmh: g("gustKmh"),
        rotationYears: g("rotationYears"),
        photoChecks: form.get("photoChecks") === "on",
      }),
    "Saved.",
  );
}

export async function createSaleAction(farmId: string, input: SaleInput): Promise<Result> {
  return run(farmId, (db, uid) => createSale(db, uid, farmId, input), "Sale saved.");
}
export async function paymentAction(farmId: string, saleId: string, _: Result, form: FormData): Promise<Result> {
  return run(farmId, (db, uid) => recordPayment(db, uid, farmId, saleId, String(form.get("amount") ?? "")), "Payment recorded.");
}
export async function cancelSaleAction(farmId: string, saleId: string): Promise<Result> {
  return run(farmId, (db, uid) => cancelSale(db, uid, farmId, saleId), "Sale cancelled.");
}
export async function customerAction(farmId: string, _: Result, form: FormData): Promise<Result> {
  return run(farmId, (db, uid) => createCustomer(db, uid, farmId, { name: String(form.get("name") ?? ""), contact: String(form.get("contact") ?? ""), notes: String(form.get("notes") ?? "") }), "Customer added.");
}
export async function expenseAction(farmId: string, _: Result, form: FormData): Promise<Result> {
  const g = (k: string) => String(form.get(k) ?? "");
  return run(
    farmId,
    (db, uid) =>
      createExpense(db, uid, farmId, {
        spentOn: g("spentOn"),
        category: g("category"),
        description: g("description"),
        supplier: g("supplier"),
        amount: g("amount"),
        cropId: g("cropId"),
        plantingId: g("plantingId"),
        blockId: g("blockId"),
        idempotencyKey: g("idem"),
      }),
    "Cost recorded.",
  );
}
export async function deleteExpenseAction(farmId: string, id: string): Promise<Result> {
  return run(farmId, (db, uid) => deleteExpense(db, uid, farmId, id), "Removed.");
}
export async function saveBoundaryAction(farmId: string, blockId: string, geometry: unknown | null, useArea: boolean): Promise<Result> {
  return run(farmId, (db, uid) => saveBoundary(db, uid, farmId, blockId, geometry, useArea), geometry ? "Boundary saved." : "Boundary removed.");
}
export async function importGeoJsonAction(farmId: string, text: string): Promise<Result> {
  return run(
    farmId,
    async (db, uid) => {
      let json: unknown;
      try {
        json = JSON.parse(text);
      } catch {
        throw new Error("not-json");
      }
      return importGeoJson(db, uid, farmId, json);
    },
    "Imported.",
  ).then((r) => (r?.error && /went wrong/.test(r.error) ? { error: "That file is not valid GeoJSON." } : r));
}
export async function suggestBlocksAction(farmId: string, q: { start: string; end?: string; family?: string }): Promise<Result> {
  return run(farmId, (db, uid) => suggestBlocks(db, uid, farmId, q), "", "none");
}
export async function refreshWeatherAction(farmId: string): Promise<Result> {
  return run(farmId, (db, uid) => getWeather(db, uid, farmId, { force: true }), "Updated.");
}
