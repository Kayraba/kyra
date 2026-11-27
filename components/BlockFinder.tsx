"use client";
import { useT } from "@/i18n/client";
import { useState, useTransition } from "react";
import { suggestBlocksAction } from "@/app/farms/[farmId]/more-actions";

type Fit = { blockId: string; name: string; free: boolean; rotationOk: boolean; reasons: string[] };

export function BlockFinder({ farmId, families, today, rotationYears }: { farmId: string; families: string[]; today: string; rotationYears: number }) {
  const tr = useT();
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState("");
  const [family, setFamily] = useState("");
  const [res, setRes] = useState<Fit[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, go] = useTransition();
  return (
    <div>
      <form
        className="grid gap-3 sm:grid-cols-3 sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          go(async () => {
            const r = await suggestBlocksAction(farmId, { start, end, family });
            setErr(r?.error ?? null);
            setRes(r?.error ? null : (r?.data as Fit[]));
          });
        }}
      >
        <div><label className="label" htmlFor="bf-start">{tr("Planting date")}</label><input id="bf-start" type="date" className="input" value={start} onChange={(e) => setStart(e.target.value)} required /></div>
        <div><label className="label" htmlFor="bf-end">{tr("Free again (optional)")}</label><input id="bf-end" type="date" className="input" value={end} onChange={(e) => setEnd(e.target.value)} /></div>
        <div>
          <label className="label" htmlFor="bf-fam">{tr("Family (optional)")}</label>
          <input id="bf-fam" className="input" list="bf-fams" value={family} onChange={(e) => setFamily(e.target.value)} />
          <datalist id="bf-fams">{families.map((f) => <option key={f} value={f} />)}</datalist>
        </div>
        <div className="sm:col-span-3"><button className="btn btn-primary" type="submit" disabled={pending}>{pending ? tr("Checking…") : tr("Find blocks")}</button></div>
      </form>
      <p className="hint">{tr("Leave \"free again\" empty for trees or anything that stays in the ground.")}{" "}{rotationYears ? tr("Rotation gap: {0} year(s).", [rotationYears]) : tr("Rotation check is off (Team & settings).")}</p>
      {err && <p role="alert" className="mt-3 text-sm text-red-700">{tr(err)}</p>}
      {res && (
        <ul className="mt-4 space-y-2" aria-live="polite">
          {res.length === 0 && <li className="text-sm text-muted">{tr("Add blocks on the Workbook's Blocks sheet first.")}</li>}
          {res.map((f) => (
            <li key={f.blockId} className={`rounded-xl border px-4 py-3 text-sm ${f.free && f.rotationOk ? "border-forest-200 bg-forest-50" : f.free ? "border-amber-200 bg-amber-50" : "border-line bg-white opacity-80"}`}>
              <p className="font-semibold">
                {tr(f.name)} — {f.free && f.rotationOk ? tr("free") : f.free ? tr("free, but check rotation") : tr("occupied")}
              </p>
              {f.reasons.length > 0 && <ul className="mt-1 list-disc pl-5 text-muted">{f.reasons.map((r) => <li key={r}>{tr(r)}</li>)}</ul>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
