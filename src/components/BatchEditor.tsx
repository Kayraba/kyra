"use client";
import { useT } from "@/i18n/client";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Calculator, Save } from "lucide-react";
import { saveWorkbookAction } from "@/app/farms/[farmId]/ops-actions";
import { ReschedulePreviewDialog } from "./ReschedulePreviewDialog";
import type { RescheduleDecisions, ReschedulePreview } from "@/server/reschedule";
import { addDays, daysBetween, normalizeDateInput } from "@/domain/dates";
import { plantsForArea, seedsNeeded } from "@/domain/season";
import { plannedRevenue } from "@/domain/schedule";
import { PLANTING_STATUSES } from "@/domain/crops";

export interface EditorCrop {
  id: string;
  label: string;
  nursery_days: number | null;
  days_to_harvest: number | null;
  harvest_weeks: number | null;
  spacing_cm: number | null;
  row_spacing_cm: number | null;
  yield_per_plant: number | null;
  yield_unit: string | null;
  planned_price_minor: number | null;
  germination_pct: number | null;
}
export interface EditorBlock {
  id: string;
  label: string;
  m2: number | null;
}

type Values = Record<string, string>;

/** Schematic of a 2 m × 2 m patch at the chosen spacing. */
function SpacingSketch({ spacing, rowSpacing }: { spacing: number; rowSpacing: number }) {
  const tr = useT();
  const size = 200; // cm
  const rows = Math.max(1, Math.min(40, Math.floor(size / rowSpacing)));
  const per = Math.max(1, Math.min(40, Math.floor(size / spacing)));
  const dots: [number, number][] = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < per; c++) dots.push([(c + 0.5) * spacing, (r + 0.5) * rowSpacing]);
  return (
    <figure>
      <svg viewBox={`0 0 ${size} ${size}`} className="h-40 w-40 rounded-lg border border-line bg-[#f3eadb]" role="img" aria-label={tr("{0} rows of {1} plants in a 2 by 2 metre patch", [rows, per])}>
        {Array.from({ length: rows }, (_, r) => <line key={r} x1={0} x2={size} y1={(r + 0.5) * rowSpacing} y2={(r + 0.5) * rowSpacing} stroke="#d8c8ab" strokeWidth={1} strokeDasharray="3 3" />)}
        {dots.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={Math.max(1.6, Math.min(spacing, rowSpacing) / 6)} fill="#2f6b4f" />)}
      </svg>
      <figcaption className="mt-1 text-xs text-muted">{tr("2 m × 2 m patch:")}{" "}{rows}{" "}{tr("row")}{rows === 1 ? "" : "s"} × {per}{" "}{tr("plant")}{per === 1 ? "" : "s"}</figcaption>
    </figure>
  );
}

export function BatchEditor({
  farmId,
  batch,
  crops,
  blocks,
  currency,
  showMoney,
}: {
  farmId: string;
  batch: { id: string; revision: number; values: Values };
  crops: EditorCrop[];
  blocks: EditorBlock[];
  currency: string;
  showMoney: boolean;
}) {
  const tr = useT();
  const router = useRouter();
  const [v, setV] = useState<Values>(batch.values);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [preview, setPreview] = useState<ReschedulePreview | null>(null);
  const [pending, start] = useTransition();
  const set = (k: string, val: string) => {
    setV((x) => ({ ...x, [k]: val }));
    setMsg(null);
  };
  const crop = crops.find((c) => c.label === v.crop) ?? null;
  const block = blocks.find((b) => b.label === v.block) ?? null;
  const num = (s?: string) => (s && s.trim() && Number.isFinite(Number(s.replace(",", "."))) ? Number(s.replace(",", ".")) : null);
  const spacing = num(v.spacing_cm) ?? crop?.spacing_cm ?? null;
  const rowSpacing = num(v.row_spacing_cm) ?? crop?.row_spacing_cm ?? null;
  const qty = num(v.quantity);

  const summary = useMemo(() => {
    const sown = normalizeDateInput(v.sown_on);
    const planted = normalizeDateInput(v.planted_on);
    const nursery = crop?.nursery_days ?? 0;
    const day0 = sown ?? (planted ? addDays(planted, -nursery) : null);
    const harvest = normalizeDateInput(v.expected_harvest_on) ?? (day0 && crop?.days_to_harvest ? addDays(day0, crop.days_to_harvest) : null);
    const harvestEnd = normalizeDateInput(v.ends_on) ?? (harvest ? addDays(harvest, (crop?.harvest_weeks ?? 4) * 7 - 1) : null);
    const fit = block?.m2 && spacing && rowSpacing ? plantsForArea(block.m2, spacing, rowSpacing) : null;
    const plan = plannedRevenue(qty, crop?.yield_per_plant ?? null, crop?.planned_price_minor ?? null);
    return { sown, planted, day0, estimated: !sown && nursery > 0, nurseryDays: sown && planted ? daysBetween(sown, planted) : nursery || null, harvest, harvestEnd, fit, plan };
  }, [v, crop, block, spacing, rowSpacing, qty]);

  const save = (confirm?: RescheduleDecisions) =>
    start(async () => {
      const key = batch.id;
      const res = await saveWorkbookAction(farmId, { plantings: [{ key, id: batch.id, revision: batch.revision, values: v }] }, confirm);
      if (res.ok) {
        setErrors({});
        setPreview(null);
        const moved = res.rescheduled?.batches.reduce((n, b) => n + b.move.length, 0) ?? 0;
        setMsg({ ok: moved ? `Saved. ${moved} task${moved === 1 ? "" : "s"} moved with the batch.` : "Saved." });
        router.refresh();
      } else if (res.preview) {
        setPreview(res.preview); // crew tasks are affected: show it before anything is saved
        setMsg(null);
      } else {
        setPreview(null);
        setErrors((res.errors as Record<string, Record<string, string>>)[`plantings:${key}`] ?? {});
        setMsg({ error: res.message });
      }
    });

  const field = (k: string, label: string, opts: { type?: string; hint?: string; inputMode?: "decimal" | "numeric"; placeholder?: string } = {}) => (
    <div>
      <label className="label" htmlFor={`be-${k}`}>{tr(label)}</label>
      <input id={`be-${k}`} type={opts.type ?? "text"} inputMode={opts.inputMode} className="input" value={v[k] ?? ""} placeholder={tr(opts.placeholder)} aria-invalid={errors[k] ? true : undefined} aria-describedby={errors[k] ? `be-${k}-err` : undefined} onChange={(e) => set(k, e.target.value)} />
      {errors[k] ? <p id={`be-${k}-err`} className="mt-1 text-xs text-red-700">{tr(errors[k])}</p> : opts.hint ? <p className="hint">{tr(opts.hint)}</p> : null}
    </div>
  );

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
      <div className="space-y-5">
        <fieldset className="grid gap-4 sm:grid-cols-2">
          <legend className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">{tr("Planting")}</legend>
          {field("batch_code", "Batch name")}
          <div>
            <label className="label" htmlFor="be-crop">{tr("Crop")}</label>
            <select id="be-crop" className="select" value={v.crop ?? ""} onChange={(e) => set("crop", e.target.value)}>
              {!crop && <option value={v.crop}>{tr(v.crop)}</option>}
              {crops.map((c) => <option key={c.id} value={c.label}>{tr(c.label)}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="be-block">{tr("Block / field")}</label>
            <select id="be-block" className="select" value={v.block ?? ""} onChange={(e) => set("block", e.target.value)}>
              <option value="">{tr("No block yet")}</option>
              {blocks.map((b) => <option key={b.id} value={b.label}>{tr(b.label)}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="be-status">{tr("Status")}</label>
            <select id="be-status" className="select" value={v.status || "planned"} onChange={(e) => set("status", e.target.value)}>
              {PLANTING_STATUSES.map((s) => <option key={s} value={s}>{tr(s)}</option>)}
            </select>
          </div>
        </fieldset>

        <fieldset className="grid gap-4 sm:grid-cols-2">
          <legend className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">{tr("Dates")}</legend>
          {field("sown_on", "Sown in nursery", { type: "date", hint: tr("Leave empty if sown directly in the field.") })}
          {field("planted_on", "Planted / sown in field", { type: "date" })}
          {field("expected_harvest_on", "First harvest (override)", { type: "date", hint: tr("Empty = worked out from the crop's days to harvest.") })}
          {field("ends_on", "Block free from", { type: "date", hint: tr("Empty for trees, or if not known yet.") })}
        </fieldset>

        <fieldset className="grid gap-4 sm:grid-cols-2">
          <legend className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">{tr("Spacing and quantity")}</legend>
          {field("spacing_cm", "Plant spacing (cm)", { inputMode: "decimal", placeholder: crop?.spacing_cm ? `crop default ${crop.spacing_cm}` : undefined })}
          {field("row_spacing_cm", "Row spacing (cm)", { inputMode: "decimal", placeholder: crop?.row_spacing_cm ? `crop default ${crop.row_spacing_cm}` : undefined })}
          <div>
            {field("quantity", "Quantity", { inputMode: "decimal" })}
            {summary.fit ? (
              <button type="button" className="btn btn-ghost btn-sm mt-1 px-1" onClick={() => { set("quantity", String(summary.fit)); if (!v.quantity_unit) set("quantity_unit", "plants"); }}>
                <Calculator className="h-4 w-4" aria-hidden="true" />{" "}{tr("Use")}{" "}{summary.fit.toLocaleString(tr.intl)}{" "}{tr("(fills")}{" "}{tr(block!.label)})
              </button>
            ) : null}
          </div>
          {field("quantity_unit", "Unit", { placeholder: "plants" })}
        </fieldset>

        <fieldset className="grid gap-4">
          <legend className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">{tr("Care")}</legend>
          <div>
            <label className="label" htmlFor="be-watering">{tr("Watering for this batch")}</label>
            <textarea id="be-watering" className="textarea" rows={2} value={v.watering ?? ""} onChange={(e) => set("watering", e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="be-notes">{tr("Notes")}</label>
            <textarea id="be-notes" className="textarea" rows={2} value={v.notes ?? ""} onChange={(e) => set("notes", e.target.value)} />
          </div>
        </fieldset>

        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="btn btn-primary" onClick={() => save()} disabled={pending}><Save className="h-4 w-4" aria-hidden="true" /> {pending ? tr("Saving…") : tr("Save batch")}</button>
          {preview && <ReschedulePreviewDialog preview={preview} pending={pending} onCancel={() => setPreview(null)} onConfirm={(d) => save(d)} />}
          {msg && <span role={msg.error ? "alert" : "status"} className={`text-sm ${msg.error ? "text-red-700" : "text-forest-700"}`}>{msg.error ?? tr(msg.ok)}</span>}
        </div>
      </div>

      <aside className="h-fit rounded-2xl border border-line bg-paper/70 p-4 text-sm" aria-live="polite">
        <h3 className="mb-3 font-display text-lg font-semibold text-forest-900">{tr("Summary")}</h3>
        <dl className="space-y-1.5">
          {([
            ["Day 0 (sowing)", summary.day0 ? `${tr.date(summary.day0)}${summary.estimated ? " (estimated)" : ""}` : "—"],
            ["In nursery", summary.nurseryDays ? `${summary.nurseryDays} days` : "sown directly"],
            ["Harvest", summary.harvest ? `${tr.date(summary.harvest)} → ${tr.date(summary.harvestEnd)}` : "set days to harvest on the crop"],
            ["Fits in block", summary.fit ? `${summary.fit.toLocaleString(tr.intl)} plants` : block ? "add the block's area" : "—"],
            ["Seeds needed", qty ? `${seedsNeeded(qty, crop?.germination_pct ?? null).toLocaleString(tr.intl)} (incl. losses)` : "—"],
            ["Planned harvest", summary.plan ? `${summary.plan.harvest.toLocaleString(tr.intl)} ${crop?.yield_unit ?? ""}` : "—"],
            ...(showMoney ? [["Planned revenue", summary.plan?.revenueMinor != null ? tr.money(summary.plan.revenueMinor, currency) : "—"] as [string, string]] : []),
          ] as [string, string][]).map(([k, val]) => (
            <div key={k} className="flex justify-between gap-3"><dt className="text-muted">{tr(k)}</dt><dd className="text-right font-semibold">{tr(val)}</dd></div>
          ))}
        </dl>
        {spacing && rowSpacing ? <div className="mt-4"><SpacingSketch spacing={spacing} rowSpacing={rowSpacing} /></div> : null}
        <p className="mt-3 text-xs text-muted">{tr("Planned figures use the crop's expected yield and price — your own estimates.")}</p>
      </aside>
    </div>
  );
}
