"use client";
import { useT } from "@/i18n/client";
import { useState, useTransition } from "react";
import { refreshClimateAction } from "@/app/farms/[farmId]/plan-actions";
import { toast } from "./Toaster";

export function LoadClimate({ farmId, label = "Load last year's temperatures" }: { farmId: string; label?: string }) {
  const tr = useT();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  return (
    <div>
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await refreshClimateAction(farmId);
            setErr(r?.error ?? null);
            if (r?.ok) toast({ message: r.ok });
          })
        }
      >
        {pending ? tr("Loading…") : tr(label)}
      </button>
      {err && <p role="alert" className="mt-2 text-sm text-red-700">{tr(err)}</p>}
    </div>
  );
}
