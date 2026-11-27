"use client";
import { useT } from "@/i18n/client";
import { useTransition } from "react";
import { resolveLogAction } from "@/app/farms/[farmId]/ops-actions";

export function ResolveButton({ farmId, logId }: { farmId: string; logId: string }) {
  const tr = useT();
  const [pending, start] = useTransition();
  return (
    <button type="button" className="btn btn-secondary btn-sm mt-3" disabled={pending} onClick={() => start(async () => void (await resolveLogAction(farmId, logId)))}>
      {pending ? tr("Saving…") : tr("Mark as answered")}
    </button>
  );
}
