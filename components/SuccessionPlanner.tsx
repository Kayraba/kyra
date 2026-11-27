"use client";
import { useT } from "@/i18n/client";
import { useState, useTransition } from "react";
import { createSuccessionAction, previewSuccessionAction } from "@/app/farms/[farmId]/crop-actions";

type Preview = Awaited<ReturnType<typeof previewSuccessionAction>>["data"];

export function SuccessionPlanner({ farmId, crops, blocks, today }: { farmId: string; crops: { id: string; label: string }[]; blocks: { id: string; label: string }[]; today: string }) {
  const tr = useT();
  const [form, setForm] = useState({ cropId: crops[0]?.id ?? "", firstSowing: today, count: "3", everyDays: "14", blockId: "", quantity: "", quantityUnit: "plants" });
  const [preview, setPreview] = useState<Preview | null>(null);
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [pending, start] = useTransition();
  const set = (k: keyof typeof form, v: string) => {
    setForm((f) => ({ ...f, [k]: v }));
    setPreview(null);
    setMsg(null);
  };
  if (!crops.length) return <p className="text-sm text-muted">{tr("Add a crop first (Crop guides → Crop library, or the Workbook).")}</p>;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div><label className="label" htmlFor="sp-crop">{tr("Crop")}</label><select id="sp-crop" className="select" value={form.cropId} onChange={(e) => set("cropId", e.target.value)}>{crops.map((c) => <option key={c.id} value={c.id}>{tr(c.label)}</option>)}</select></div>
        <div><label className="label" htmlFor="sp-first">{tr("First sowing")}</label><input id="sp-first" type="date" className="input" value={form.firstSowing} onChange={(e) => set("firstSowing", e.target.value)} /></div>
        <div><label className="label" htmlFor="sp-count">{tr("How many plantings")}</label><input id="sp-count" className="input" inputMode="numeric" value={form.count} onChange={(e) => set("count", e.target.value)} /></div>
        <div><label className="label" htmlFor="sp-every">{tr("Every (days)")}</label><input id="sp-every" className="input" inputMode="numeric" value={form.everyDays} onChange={(e) => set("everyDays", e.target.value)} /></div>
        <div><label className="label" htmlFor="sp-block">{tr("Block (optional)")}</label><select id="sp-block" className="select" value={form.blockId} onChange={(e) => set("blockId", e.target.value)}><option value="">{tr("Decide later")}</option>{blocks.map((b) => <option key={b.id} value={b.id}>{tr(b.label)}</option>)}</select></div>
        <div><label className="label" htmlFor="sp-qty">{tr("Plants per planting (optional)")}</label><input id="sp-qty" className="input" inputMode="numeric" value={form.quantity} onChange={(e) => set("quantity", e.target.value)} placeholder={tr("from block area")} /></div>
        <div><label className="label" htmlFor="sp-unit">{tr("Unit")}</label><input id="sp-unit" className="input" value={form.quantityUnit} onChange={(e) => set("quantityUnit", e.target.value)} /></div>
        <div className="flex items-end"><button type="button" className="btn btn-secondary w-full" disabled={pending} onClick={() => start(async () => { const r = await previewSuccessionAction(farmId, form); if (r.error) setMsg({ error: r.error }); else setPreview(r.data ?? null); })}>{tr("Preview")}</button></div>
      </div>
      <p className="hint">{tr("Example: lettuce every 14 days, 6 times, gives a steady supply instead of everything at once. Leave plants empty to work it out from the block's area and the crop's spacing.")}</p>
      {preview && (
        <div className="rounded-xl border border-line bg-paper/60 p-4">
          <p className="text-sm">
            <strong>{tr(preview.crop.label)}</strong>{preview.crop.nurseryDays ? tr(" · {0} days in the nursery", [preview.crop.nurseryDays]) : tr(" · sown directly")}
            {preview.plants ? tr(" · {0} plants each ({1})", [preview.plants.toLocaleString(tr.intl), preview.plantsSource]) : tr(" · no plant count yet")}
            {preview.seeds ? tr(" · about {0} seeds each (germination {1}% + 15% spare)", [preview.seeds.toLocaleString(tr.intl), preview.crop.germination ?? 80]) : ""}
          </p>
          <table className="mt-3 w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-muted"><tr><th className="py-1">#</th><th className="py-1">{tr("Sow in nursery")}</th><th className="py-1">{tr("Plant / sow in field")}</th><th className="py-1">{tr("Harvest")}</th></tr></thead>
            <tbody>
              {preview.rows.map((r) => (
                <tr key={r.n} className="border-t border-line">
                  <td className="py-1.5">{r.n}</td>
                  <td className="py-1.5">{r.sownOn ? tr.date(r.sownOn) : "—"}</td>
                  <td className="py-1.5">{tr.date(r.plantedOn)}</td>
                  <td className="py-1.5">{r.harvestStart ? `${tr.date(r.harvestStart)} – ${tr.date(r.harvestEnd)}` : tr("set days to harvest on the crop")}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <button type="button" className="btn btn-primary mt-3" disabled={pending} onClick={() => start(async () => { const r = await createSuccessionAction(farmId, form); setMsg(r ?? null); if (r?.ok) setPreview(null); })}>
            {pending ? tr("Creating…") : tr("Create {0} planned batch{1}", [preview.rows.length, preview.rows.length === 1 ? "" : tr("es")])}
          </button>
        </div>
      )}
      {msg && <p role={msg.error ? "alert" : "status"} className={`text-sm ${msg.error ? "text-red-700" : "text-forest-700"}`}>{msg.error ?? tr(msg.ok)}</p>}
    </div>
  );
}
