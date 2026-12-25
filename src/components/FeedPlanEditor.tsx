"use client";
import { useT } from "@/i18n/client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { Plus, Trash2 } from "lucide-react";
import { saveFeedPlanAction } from "@/app/farms/[farmId]/crop-actions";
import { RATE_BASES, fmt, rateUnit, type ProductUnit, type RateBasis } from "@/domain/fertiliser";
import type { FeedRow } from "@/server/cropbook";

interface Row { key: number; id?: string; day: string; repeatEveryDays: string; repeatUntilDay: string; stage: string; feed: string; how: string; fertiliserId: string; rate: string; rateBasis: RateBasis }
type Product = { id: string; name: string; unit: ProductUnit };
let n = 0;
const blank = (): Row => ({ key: n++, day: "", repeatEveryDays: "", repeatUntilDay: "", stage: "", feed: "", how: "", fertiliserId: "", rate: "", rateBasis: "plant" });

function when(f: { day: number; repeatEveryDays?: number | null; repeatUntilDay?: number | null }) {
  return `Day ${f.day}${f.repeatEveryDays ? `, then every ${f.repeatEveryDays} days until day ${f.repeatUntilDay}` : ""}`;
}

export function FeedPlanEditor({ farmId, cropId, initial, products, canEdit }: { farmId: string; cropId: string; initial: FeedRow[]; products: Product[]; canEdit: boolean }) {
  const tr = useT();
  const [rows, setRows] = useState<Row[]>(() =>
    initial.map((f) => ({ key: n++, id: f.id, day: String(f.day), repeatEveryDays: f.repeatEveryDays ? String(f.repeatEveryDays) : "", repeatUntilDay: f.repeatUntilDay ? String(f.repeatUntilDay) : "", stage: f.stage ?? "", feed: f.feed, how: f.how ?? "", fertiliserId: f.fertiliserId ?? "", rate: f.rate ? fmt(f.rate) : "", rateBasis: f.rateBasis ?? "plant" })),
  );
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [pending, start] = useTransition();
  const set = <F extends keyof Row>(k: number, f: F, v: Row[F]) => {
    setRows((rs) => rs.map((r) => (r.key === k ? { ...r, [f]: v } : r)));
    setDirty(true);
    setMsg(null);
  };

  if (!canEdit) {
    if (!initial.length) return <p className="card p-5 text-sm text-muted">{tr("No feeding plan for this crop yet.")}</p>;
    return (
      <ol className="card divide-y divide-line text-sm">
        {initial.map((f) => (
          <li key={f.id} className="px-4 py-3">
            <p className="font-semibold">{tr(f.feed)} <span className="font-normal text-muted">· {tr(when(f))}{f.stage ? ` · ${f.stage}` : ""}</span></p>
            {f.product && <p>{tr(f.product.name)}{f.rate && f.rateBasis ? tr(" at {0} {1}", [fmt(f.rate), rateUnit(f.product.unit, f.rateBasis)]) : ""}</p>}
            {f.how && <p className="whitespace-pre-line text-muted">{tr(f.how)}</p>}
          </li>
        ))}
      </ol>
    );
  }

  const save = () =>
    start(async () => {
      const r = await saveFeedPlanAction(
        farmId,
        cropId,
        rows.map((x) => ({ id: x.id, day: x.day, repeatEveryDays: x.repeatEveryDays, repeatUntilDay: x.repeatUntilDay, stage: x.stage, feed: x.feed, how: x.how, fertiliserId: x.fertiliserId || null, rate: x.fertiliserId ? x.rate : "", rateBasis: x.fertiliserId && x.rate.trim() ? x.rateBasis : null })),
      );
      setMsg(r ?? null);
      if (r?.ok) setDirty(false);
    });

  return (
    <div>
      {rows.length === 0 && <p className="card mb-3 p-5 text-sm text-muted">{tr("No feeding steps yet. Add the first one — for example your base dressing before planting.")}</p>}
      <ol className="space-y-3">
        {rows.map((r, i) => {
          const product = products.find((p) => p.id === r.fertiliserId);
          const name = `Step ${i + 1}`;
          return (
            <li key={r.key} className="card p-4">
              <div className="mb-3 flex items-center justify-between gap-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">{tr(name)}</p>
                <button type="button" className="btn btn-ghost btn-sm" aria-label={tr("Remove step {0}", [i + 1])} onClick={() => { setRows((rs) => rs.filter((x) => x.key !== r.key)); setDirty(true); setMsg(null); }}>
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <div className="grid gap-3 sm:grid-cols-6">
                <div className="sm:col-span-3">
                  <label className="label" htmlFor={`fd-feed-${r.key}`}>{tr("What to feed")}</label>
                  <input id={`fd-feed-${r.key}`} aria-label={tr("{0}: What to feed", [name])} className="input" value={r.feed} maxLength={200} onChange={(e) => set(r.key, "feed", e.target.value)} placeholder={tr("e.g. Base dressing, potash top-up")} />
                </div>
                <div className="sm:col-span-3">
                  <label className="label" htmlFor={`fd-stage-${r.key}`}>{tr("Stage (optional)")}</label>
                  <input id={`fd-stage-${r.key}`} aria-label={tr("{0}: Stage (optional)", [name])} className="input" value={r.stage} maxLength={120} onChange={(e) => set(r.key, "stage", e.target.value)} />
                </div>
                <div className="sm:col-span-2">
                  <label className="label" htmlFor={`fd-day-${r.key}`}>{tr("Day from sowing")}</label>
                  <input id={`fd-day-${r.key}`} aria-label={tr("{0}: Day from sowing", [name])} className="input" inputMode="numeric" value={r.day} onChange={(e) => set(r.key, "day", e.target.value)} />
                </div>
                <div className="sm:col-span-2">
                  <label className="label" htmlFor={`fd-every-${r.key}`}>{tr("Repeat every (days)")}</label>
                  <input id={`fd-every-${r.key}`} aria-label={tr("{0}: Repeat every (days)", [name])} className="input" inputMode="numeric" value={r.repeatEveryDays} onChange={(e) => set(r.key, "repeatEveryDays", e.target.value)} placeholder={tr("no repeat")} />
                </div>
                <div className="sm:col-span-2">
                  <label className="label" htmlFor={`fd-until-${r.key}`}>{tr("…until day")}</label>
                  <input id={`fd-until-${r.key}`} aria-label={tr("{0}: …until day", [name])} className="input" inputMode="numeric" value={r.repeatUntilDay} onChange={(e) => set(r.key, "repeatUntilDay", e.target.value)} disabled={!r.repeatEveryDays.trim()} />
                </div>
                <div className="sm:col-span-6">
                  <label className="label" htmlFor={`fd-how-${r.key}`}>{tr("How / notes (optional)")}</label>
                  <input id={`fd-how-${r.key}`} aria-label={tr("{0}: How / notes (optional)", [name])} className="input" value={r.how} maxLength={1000} onChange={(e) => set(r.key, "how", e.target.value)} />
                </div>
              </div>
              <div className="mt-3 grid gap-3 rounded-xl bg-paper p-3 sm:grid-cols-6">
                <div className="sm:col-span-3">
                  <label className="label" htmlFor={`fd-product-${r.key}`}>{tr("Your product (optional)")}</label>
                  <select id={`fd-product-${r.key}`} aria-label={tr("{0}: Your product (optional)", [name])} className="select" value={r.fertiliserId} onChange={(e) => set(r.key, "fertiliserId", e.target.value)} disabled={!products.length}>
                    <option value="">{products.length ? tr("Not chosen") : tr("No products added yet")}</option>
                    {products.map((p) => <option key={p.id} value={p.id}>{tr(p.name)}</option>)}
                  </select>
                </div>
                <div className="sm:col-span-1">
                  <label className="label" htmlFor={`fd-rate-${r.key}`}>{tr("Your rate")}</label>
                  <input id={`fd-rate-${r.key}`} aria-label={tr("{0}: Your rate", [name])} className="input" inputMode="decimal" value={r.rate} onChange={(e) => set(r.key, "rate", e.target.value)} disabled={!product} />
                </div>
                <div className="sm:col-span-2">
                  <label className="label" htmlFor={`fd-basis-${r.key}`}>{tr("Rate is in")}</label>
                  <select id={`fd-basis-${r.key}`} aria-label={tr("{0}: Rate is in", [name])} className="select" value={r.rateBasis} onChange={(e) => set(r.key, "rateBasis", e.target.value as RateBasis)} disabled={!product}>
                    {RATE_BASES.map((b) => <option key={b} value={b}>{tr(rateUnit(product?.unit ?? "kg", b))}</option>)}
                  </select>
                </div>
              </div>
            </li>
          );
        })}
      </ol>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setRows((rs) => [...rs, blank()]); setDirty(true); setMsg(null); }}>
          <Plus className="h-4 w-4" aria-hidden="true" />{" "}{tr("Add step")}</button>
        <button type="button" className="btn btn-primary btn-sm" disabled={!dirty || pending} onClick={save}>
          {pending ? tr("Saving…") : tr("Save feeding plan")}
        </button>
        <span className="text-sm" aria-live="polite">{msg?.error ? <span className="text-red-700">{msg.error}</span> : msg?.ok ?? (dirty ? tr("Unsaved changes") : "")}</span>
      </div>
      <p className="hint mt-2">{tr("Days count from sowing (negative = before sowing, e.g. bed preparation). Each batch of this crop gets these steps as dates on its page, and you can turn them into tasks. With your product and your rate on a step, Kyra works out the amount for each batch (rate × its plants or area) and adds up what to buy. The rate is yours — from your soil test, agronomist or the label. Kyra never suggests one.")}{!products.length && <> <Link className="font-medium text-forest-700 underline" href={`/farms/${farmId}/fertiliser/products`}>{tr("Add your fertiliser products")}</Link>{" "}{tr("to choose them here.")}</>}
      </p>
    </div>
  );
}
