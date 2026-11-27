// Seed lots: is a lot still good, and which lot does a sowing come out of. Pure and deterministic.
import { daysBetween } from "./dates";

export type LotState = "ok" | "expiring" | "expired" | "empty";
export const EXPIRING_WITHIN_DAYS = 120;

export function lotState(lot: { expiresOn: string | null; balance: number }, today: string): LotState {
  if (lot.expiresOn && lot.expiresOn < today) return "expired";
  if (lot.balance <= 0) return "empty";
  if (lot.expiresOn && daysBetween(today, lot.expiresOn) <= EXPIRING_WITHIN_DAYS) return "expiring";
  return "ok";
}

export interface LotStock {
  id: string;
  unit: "seeds" | "g";
  balance: number;
  expiresOn: string | null;
  purchasedOn: string | null;
}

/**
 * Takes `need` seeds from the lots that expire soonest (then the oldest purchase), skipping expired
 * and empty lots and lots counted by weight. Returns what comes out of each lot and what is missing.
 */
export function allocateSeeds(lots: LotStock[], need: number, today: string): { takes: { lotId: string; amount: number }[]; short: number } {
  let left = Math.max(0, Math.ceil(need));
  const usable = lots
    .filter((l) => l.unit === "seeds" && l.balance > 0 && !(l.expiresOn && l.expiresOn < today))
    .sort((a, b) => (a.expiresOn ?? "9999").localeCompare(b.expiresOn ?? "9999") || (a.purchasedOn ?? "9999").localeCompare(b.purchasedOn ?? "9999") || a.id.localeCompare(b.id));
  const takes: { lotId: string; amount: number }[] = [];
  for (const l of usable) {
    if (left <= 0) break;
    const amount = Math.min(left, Math.floor(l.balance));
    if (amount <= 0) continue;
    takes.push({ lotId: l.id, amount });
    left -= amount;
  }
  return { takes, short: left };
}
