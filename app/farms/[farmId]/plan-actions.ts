"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/server/auth";
import { getDb } from "@/server/db";
import { userMessage } from "@/server/errors";
import { addSeedLot, adjustSeedLot, archiveSeedLot } from "@/server/seeds";
import { applyPlacements, placePlanting, previewOptimise, setBlockBeds, type OptimisePreview } from "@/server/cropmap";
import { refreshClimate } from "@/server/climate";
import type { Placement } from "@/domain/beds";

export type PlanResult = { ok?: string; error?: string } | undefined;

async function run(farmId: string, fn: (db: Awaited<ReturnType<typeof getDb>>, userId: string) => Promise<unknown>, ok: string | ((v: unknown) => string)): Promise<PlanResult> {
  const user = await requireUser();
  try {
    const v = await fn(await getDb(), user.id);
    revalidatePath(`/farms/${farmId}`, "layout");
    return { ok: typeof ok === "string" ? ok : ok(v) };
  } catch (e) {
    return { error: userMessage(e) };
  }
}

// ---------- Seed inventory ----------
export async function addSeedLotAction(farmId: string, _: PlanResult, form: FormData): Promise<PlanResult> {
  const g = (k: string) => String(form.get(k) ?? "");
  return run(
    farmId,
    (db, uid) =>
      addSeedLot(db, uid, farmId, {
        cropId: g("cropId"),
        supplier: g("supplier"),
        lotNumber: g("lotNumber"),
        unit: g("unit"),
        quantity: g("quantity"),
        purchasedOn: g("purchasedOn"),
        expiresOn: g("expiresOn"),
        organic: form.get("organic") === "on",
        treated: form.get("treated") === "on",
        pelleted: form.get("pelleted") === "on",
        notes: g("notes"),
      }),
    "Lot added to the seed inventory.",
  );
}

export async function adjustSeedLotAction(farmId: string, lotId: string, _: PlanResult, form: FormData): Promise<PlanResult> {
  const g = (k: string) => String(form.get(k) ?? "");
  return run(
    farmId,
    (db, uid) => adjustSeedLot(db, uid, farmId, lotId, { kind: g("kind"), change: g("change"), movedOn: g("movedOn"), note: g("note") }),
    (v) => `Stock adjusted. Balance: ${(v as { balance: number }).balance}.`,
  );
}

export async function archiveSeedLotAction(farmId: string, lotId: string): Promise<PlanResult> {
  return run(farmId, (db, uid) => archiveSeedLot(db, uid, farmId, lotId), "Lot removed from the inventory.");
}

// ---------- Crop map ----------
export async function setBlockBedsAction(farmId: string, blockId: string, _: PlanResult, form: FormData): Promise<PlanResult> {
  return run(farmId, (db, uid) => setBlockBeds(db, uid, farmId, blockId, String(form.get("beds") ?? "")), "Beds saved.");
}

export async function placePlantingAction(farmId: string, plantingId: string, _: PlanResult, form: FormData): Promise<PlanResult> {
  const g = (k: string) => String(form.get(k) ?? "");
  return run(farmId, (db, uid) => placePlanting(db, uid, farmId, plantingId, { blockId: g("blockId"), bedFrom: g("bedFrom"), bedSpan: g("bedSpan") }), "Planting placed.");
}

export async function clearPlacementAction(farmId: string, plantingId: string): Promise<PlanResult> {
  return run(farmId, (db, uid) => placePlanting(db, uid, farmId, plantingId, { blockId: "", bedFrom: "", bedSpan: "" , keepBlock: true }), "Taken off its beds.");
}

export async function previewOptimiseAction(farmId: string, year: number): Promise<{ preview?: OptimisePreview; error?: string }> {
  const user = await requireUser();
  try {
    return { preview: await previewOptimise(await getDb(), user.id, farmId, year) };
  } catch (e) {
    return { error: userMessage(e) };
  }
}

export async function applyPlacementsAction(farmId: string, year: number, placements: Placement[]): Promise<PlanResult> {
  return run(farmId, (db, uid) => applyPlacements(db, uid, farmId, year, placements), (v) => `${v as number} planting${v === 1 ? "" : "s"} placed on beds.`);
}

// ---------- Climate ----------
export async function refreshClimateAction(farmId: string): Promise<PlanResult> {
  return run(farmId, (db, uid) => refreshClimate(db, uid, farmId, { force: true }), "Climate record updated.");
}
