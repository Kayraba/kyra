"use client";
import { useT } from "@/i18n/client";
import { LocateFixed } from "lucide-react";
import { useActionState, useRef, useState } from "react";
import { saveFarmOptionsAction, type Result } from "@/app/farms/[farmId]/more-actions";
import { DEFAULT_THRESHOLDS } from "@/domain/weather";
import { SubmitButton } from "./SubmitButton";
import type { FarmSettings } from "@/server/farms";

export function FarmOptionsForm({ farmId, latitude, longitude, settings }: { farmId: string; latitude: number | null; longitude: number | null; settings: FarmSettings }) {
  const tr = useT();
  const [state, action] = useActionState<Result, FormData>(saveFarmOptionsAction.bind(null, farmId), undefined);
  const latRef = useRef<HTMLInputElement>(null);
  const lonRef = useRef<HTMLInputElement>(null);
  const [gpsMsg, setGpsMsg] = useState<string | null>(null);
  const w = settings.weather ?? {};
  const useLocation = () => {
    if (!navigator.geolocation) return setGpsMsg("This browser can't share its location.");
    setGpsMsg("Finding your location…");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        if (latRef.current) latRef.current.value = p.coords.latitude.toFixed(5);
        if (lonRef.current) lonRef.current.value = p.coords.longitude.toFixed(5);
        setGpsMsg(`Filled in (accuracy about ${Math.round(p.coords.accuracy)} m). Press Save.`);
      },
      () => setGpsMsg("Couldn't get your location. Allow location access, or type the numbers."),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  };
  return (
    <form action={action} className="space-y-6">
      {state?.error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{tr(state.error)}</p>}
      {state?.ok && <p role="status" className="rounded-xl border border-forest-100 bg-forest-50 px-4 py-3 text-sm text-forest-800">{tr(state.ok)}</p>}
      <fieldset>
        <legend className="font-semibold">{tr("Farm location")}</legend>
        <p className="hint mb-3">{tr("Used for the weather forecast. Tip: in Google Maps, press and hold on the farm and copy the two numbers.")}</p>
        <div className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <div><label className="label" htmlFor="lat">{tr("Latitude")}</label><input ref={latRef} id="lat" name="latitude" className="input" inputMode="decimal" defaultValue={latitude ?? ""} placeholder={tr("e.g. 40.98765")} /></div>
          <div><label className="label" htmlFor="lon">{tr("Longitude")}</label><input ref={lonRef} id="lon" name="longitude" className="input" inputMode="decimal" defaultValue={longitude ?? ""} placeholder={tr("e.g. 38.12345")} /></div>
          <button type="button" className="btn btn-secondary" onClick={useLocation}><LocateFixed className="h-4 w-4" aria-hidden="true" />{" "}{tr("Use my location")}</button>
        </div>
        {gpsMsg && <p className="hint" aria-live="polite">{tr(gpsMsg)}</p>}
      </fieldset>
      <fieldset>
        <legend className="font-semibold">{tr("Weather alerts")}</legend>
        <p className="hint mb-3">{tr("Kyra warns on the Today and Weather pages when the forecast reaches these values. Defaults are shown; set what matters for your crops.")}</p>
        <div className="grid gap-4 sm:grid-cols-4">
          <div><label className="label" htmlFor="frost">{tr("Frost: low at or below (°C)")}</label><input id="frost" name="frostC" className="input" inputMode="decimal" defaultValue={w.frostC ?? DEFAULT_THRESHOLDS.frostC} /></div>
          <div><label className="label" htmlFor="heat">{tr("Heat: high at or above (°C)")}</label><input id="heat" name="heatC" className="input" inputMode="decimal" defaultValue={w.heatC ?? DEFAULT_THRESHOLDS.heatC} /></div>
          <div><label className="label" htmlFor="rain">{tr("Heavy rain (mm/day)")}</label><input id="rain" name="rainMm" className="input" inputMode="decimal" defaultValue={w.rainMm ?? DEFAULT_THRESHOLDS.rainMm} /></div>
          <div><label className="label" htmlFor="gust">{tr("Wind gusts (km/h)")}</label><input id="gust" name="gustKmh" className="input" inputMode="decimal" defaultValue={w.gustKmh ?? DEFAULT_THRESHOLDS.gustKmh} /></div>
        </div>
      </fieldset>
      <fieldset>
        <legend className="font-semibold">{tr("Planning")}</legend>
        <div className="mt-2 sm:w-1/2">
          <label className="label" htmlFor="rot">{tr("Rotation gap (years)")}</label>
          <input id="rot" name="rotationYears" className="input" inputMode="numeric" defaultValue={settings.rotationYears ?? 0} />
          <p className="hint">{tr("Warn when a crop of the same plant family goes back into a block within this many years. 0 = don't check. (Uses the Family column on the Crops sheet.)")}</p>
        </div>
      </fieldset>
      <fieldset>
        <legend className="font-semibold">{tr("Photo checks")}</legend>
        <label className="mt-2 flex items-start gap-2 text-sm">
          <input type="checkbox" name="photoChecks" defaultChecked={settings.photoChecks !== false} className="mt-1" />
          <span>{tr("Allow team members to send crop photos to Gemini for a check. Photos go to Google to be answered and are not stored by Kyra.")}</span>
        </label>
      </fieldset>
      <SubmitButton>{tr("Save")}</SubmitButton>
    </form>
  );
}
