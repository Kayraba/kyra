"use client";
import { useT } from "@/i18n/client";
import { useTransition } from "react";
import { seedStatusAction } from "@/app/farms/[farmId]/crop-actions";

const LABELS: Record<string, string> = { to_order: "To order", ordered: "Ordered", received: "Received", have: "Already have" };

export function SeedStatus({ farmId, cropId, status, label, canEdit }: { farmId: string; cropId: string; status: string; label: string; canEdit: boolean }) {
  const tr = useT();
  const [pending, start] = useTransition();
  if (!canEdit) return <span className={`chip ${status === "to_order" ? "chip-warn" : ""}`}>{tr(LABELS[status])}</span>;
  return (
    <select aria-label={tr("Seed status for {0}", [label])} className="select min-h-8 w-36 py-0.5 text-sm" defaultValue={status} disabled={pending} onChange={(e) => start(async () => void (await seedStatusAction(farmId, cropId, e.target.value)))}>
      {Object.entries(LABELS).map(([k, v]) => <option key={k} value={k}>{tr(v)}</option>)}
    </select>
  );
}
