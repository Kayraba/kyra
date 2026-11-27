"use client";
import { useT } from "@/i18n/client";
import { useActionState, useMemo } from "react";
import type { ActionState } from "@/app/farm-actions";
import { SubmitButton } from "./SubmitButton";
import { COMMON_CURRENCIES } from "@/domain/money";

const COMMON_TZ = ["Europe/Istanbul", "Europe/London", "Europe/Berlin", "Europe/Athens", "Asia/Dubai", "Asia/Kolkata", "Africa/Nairobi", "America/New_York", "America/Los_Angeles", "Australia/Sydney", "UTC"];

export function FarmForm({
  action,
  initial,
  submitLabel,
}: {
  action: (s: ActionState, f: FormData) => Promise<ActionState>;
  initial?: { name: string; location: string | null; timezone: string; area_unit: string; currency?: string };
  submitLabel: string;
}) {
  const tr = useT();
  const [state, formAction] = useActionState(action, undefined);
  const zones = useMemo(() => {
    const local = typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "UTC";
    let all: string[] = COMMON_TZ;
    try {
      all = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("timeZone") ?? COMMON_TZ;
    } catch {}
    return { local, all: Array.from(new Set([local, ...all, "UTC"])) };
  }, []);
  return (
    <form action={formAction} className="space-y-5">
      {state?.error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{tr(state.error)}</div>}
      {state?.ok && <div role="status" className="rounded-xl border border-forest-100 bg-forest-50 px-4 py-3 text-sm text-forest-800">{tr(state.ok)}</div>}
      <div>
        <label className="label" htmlFor="name">{tr("Farm name")}</label>
        <input className="input" id="name" name="name" required maxLength={120} defaultValue={initial?.name} placeholder={tr("e.g. Hillside Hazelnut Plantation")} />
      </div>
      <div>
        <label className="label" htmlFor="location">{tr("Location (optional)")}</label>
        <input className="input" id="location" name="location" maxLength={200} defaultValue={initial?.location ?? ""} placeholder={tr("Village, region, country")} />
        <p className="hint">{tr("Just for your reference — Kyra doesn't share it.")}</p>
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="timezone">{tr("Time zone")}</label>
          <select className="select" id="timezone" name="timezone" defaultValue={initial?.timezone ?? zones.local}>
            {zones.all.map((z) => <option key={z} value={z}>{z.replace(/_/g, " ")}</option>)}
          </select>
          <p className="hint">{tr("Decides what \"today\" means for tasks and growth stages.")}</p>
        </div>
        <div>
          <label className="label" htmlFor="areaUnit">{tr("Area unit")}</label>
          <select className="select" id="areaUnit" name="areaUnit" defaultValue={initial?.area_unit ?? "ha"}>
            <option value="m2">{tr("Square metres (m²)")}</option>
            <option value="ha">{tr("Hectares (ha)")}</option>
            <option value="acre">{tr("Acres")}</option>
          </select>
          <p className="hint">{tr("Default for new blocks. Each block can use its own unit.")}</p>
        </div>
      </div>
      <div className="sm:w-1/2">
        <label className="label" htmlFor="currency">{tr("Currency")}</label>
        <select className="select" id="currency" name="currency" defaultValue={initial?.currency ?? "TRY"}>
          {COMMON_CURRENCIES.map((c) => <option key={c} value={c}>{tr(c)}</option>)}
        </select>
        <p className="hint">{tr("Used for sales and costs. Kyra does not convert between currencies.")}</p>
      </div>
      <SubmitButton className="btn btn-primary btn-lg">{tr(submitLabel)}</SubmitButton>
    </form>
  );
}
