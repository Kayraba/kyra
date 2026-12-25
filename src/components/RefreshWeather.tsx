"use client";
import { useT } from "@/i18n/client";
import { useTransition, useState } from "react";
import { refreshWeatherAction } from "@/app/farms/[farmId]/more-actions";

export function RefreshWeather({ farmId }: { farmId: string }) {
  const tr = useT();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <span className="inline-flex items-center gap-2">
      <button type="button" className="btn btn-secondary btn-sm" disabled={pending} onClick={() => start(async () => setMsg((await refreshWeatherAction(farmId))?.error ?? null))}>
        {pending ? tr("Checking…") : tr("Refresh")}
      </button>
      {msg && <span role="alert" className="text-xs text-red-700">{tr(msg)}</span>}
    </span>
  );
}
