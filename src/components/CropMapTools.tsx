"use client";
import { useT } from "@/i18n/client";
import { Sparkles } from "lucide-react";
import { useState, useTransition } from "react";
import { applyPlacementsAction, clearPlacementAction, placePlantingAction, previewOptimiseAction, setBlockBedsAction, type PlanResult } from "@/app/farms/[farmId]/plan-actions";
import type { OptimisePreview } from "@/server/cropmap";
import { toast } from "./Toaster";

const pct = (v: number | null) => (v === null ? "—" : `${Math.round(v * 100)}%`);

/**
 * Runs a form's action and confirms with a toast. The toast is raised from the call itself, not from
 * the form's state: saving often moves the form to another part of the page, which resets that state.
 */
function useSubmit(run: (form: FormData) => Promise<PlanResult>) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    start(async () => {
      const r = await run(form);
      setError(r?.error ?? null);
      if (r?.ok) toast({ message: r.ok });
    });
  };
  return { pending, error, onSubmit };
}

export function BedsForm({ farmId, blockId, beds, name }: { farmId: string; blockId: string; beds: number; name: string }) {
  const tr = useT();
  const { pending, error, onSubmit } = useSubmit((form) => setBlockBedsAction(farmId, blockId, undefined, form));
  return (
    <form onSubmit={onSubmit} className="flex items-center gap-2 text-sm">
      <label htmlFor={`beds-${blockId}`} className="text-muted">{tr("Beds in")}{" "}{tr(name)}</label>
      <input id={`beds-${blockId}`} name="beds" type="number" min={0} max={500} defaultValue={beds || ""} className="input min-h-8 w-20 py-0.5" placeholder="0" />
      <button type="submit" className="btn btn-secondary btn-sm" disabled={pending}>{pending ? tr("Saving…") : tr("Save")}</button>
      {error && <span role="alert" className="text-sm text-red-700">{tr(error)}</span>}
    </form>
  );
}

export function PlaceForm({ farmId, plantingId, code, blocks, blockId, bedSpan }: { farmId: string; plantingId: string; code: string; blocks: { id: string; name: string; beds: number }[]; blockId: string | null; bedSpan: number }) {
  const tr = useT();
  const { pending, error, onSubmit } = useSubmit((form) => placePlantingAction(farmId, plantingId, undefined, form));
  const usable = blocks.filter((b) => b.beds > 0);
  if (!usable.length) return null;
  return (
    <form onSubmit={onSubmit} className="mt-2 flex flex-wrap items-end gap-2 text-xs">
      <label className="flex flex-col gap-0.5"><span className="text-muted">{tr("Block")}</span>
        <select name="blockId" className="select min-h-8 w-32 py-0.5 text-xs" defaultValue={usable.some((b) => b.id === blockId) ? blockId! : usable[0]!.id} aria-label={tr("Block for {0}", [code])}>
          {usable.map((b) => <option key={b.id} value={b.id}>{tr(b.name)} ({b.beds})</option>)}
        </select>
      </label>
      <label className="flex flex-col gap-0.5"><span className="text-muted">{tr("First bed")}</span><input name="bedFrom" type="number" min={1} max={500} required className="input min-h-8 w-16 py-0.5 text-xs" aria-label={tr("First bed for {0}", [code])} /></label>
      <label className="flex flex-col gap-0.5"><span className="text-muted">{tr("Beds")}</span><input name="bedSpan" type="number" min={1} max={500} defaultValue={bedSpan} className="input min-h-8 w-14 py-0.5 text-xs" aria-label={tr("Beds needed for {0}", [code])} /></label>
      <button type="submit" className="btn btn-secondary btn-sm" disabled={pending}>{pending ? tr("Placing…") : tr("Place")}</button>
      {error && <p role="alert" className="w-full text-xs text-red-700">{tr(error)}</p>}
    </form>
  );
}

export function ClearPlacement({ farmId, plantingId, code }: { farmId: string; plantingId: string; code: string }) {
  const tr = useT();
  const [pending, start] = useTransition();
  return (
    <button type="button" className="text-xs font-semibold text-forest-700 underline" disabled={pending} onClick={() => start(async () => { const r = await clearPlacementAction(farmId, plantingId); toast(r?.error ? { message: r.error, tone: "error" } : { message: tr("{0} taken off its beds.", [code]) }); })}>{tr("Take off beds")}<span className="sr-only"> ({tr(code)})</span>
    </button>
  );
}

/** "Find beds": shows what the helper would do, then saves it only when asked. */
export function OptimiseButton({ farmId, year, unplaced }: { farmId: string; year: number; unplaced: number }) {
  const tr = useT();
  const [pending, start] = useTransition();
  const [preview, setPreview] = useState<OptimisePreview | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const run = () =>
    start(async () => {
      setErr(null);
      const r = await previewOptimiseAction(farmId, year);
      if (r.error) setErr(r.error);
      setPreview(r.preview ?? null);
    });
  const apply = () =>
    start(async () => {
      if (!preview) return;
      const r = await applyPlacementsAction(farmId, year, preview.placements.map((p) => ({ id: p.id, blockId: p.blockId, bedFrom: p.bedFrom })));
      if (r?.error) return setErr(r.error);
      setPreview(null);
      toast({ message: r?.ok ?? tr("Placed."), detail: tr("The crop map and its score are up to date.") });
    });
  return (
    <div>
      <button type="button" className="btn btn-primary w-full" disabled={pending || unplaced === 0} onClick={run}>
        <Sparkles className="h-4 w-4" aria-hidden="true" /> {pending && !preview ? tr("Trying layouts…") : tr("Find beds for {0} planting{1}", [unplaced, unplaced === 1 ? "" : "s"])}
      </button>
      {unplaced === 0 && <p className="mt-2 text-xs text-muted">{tr("Every planting this year has its beds.")}</p>}
      {err && <p role="alert" className="mt-2 text-sm text-red-700">{tr(err)}</p>}
      {preview && (
        <div className="mt-3 rounded-xl border border-line bg-paper p-3 text-sm fade-in" role="region" aria-label={tr("Suggested placement")}>
          <p className="font-semibold text-ink">{preview.placements.length ? tr("Suggestion: {0} planting{1} placed", [preview.placements.length, preview.placements.length === 1 ? "" : "s"]) : tr("No free beds found")}</p>
          <p className="text-xs text-muted">{tr("Best of")}{" "}{preview.scenarios.toLocaleString(tr.intl)}{" "}{tr("layouts tried. Score")}{" "}{tr(pct(preview.before.overall))} → <strong className="text-forest-700">{tr(pct(preview.after.overall))}</strong>{tr(". Plantings that already have beds are not moved.")}</p>
          {preview.placements.length > 0 && (
            <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto text-xs">
              {preview.placements.map((p) => (
                <li key={p.id} className="flex justify-between gap-2 rounded-lg bg-white px-2 py-1">
                  <span className="truncate"><strong>{p.code}</strong> · {tr(p.cropLabel)}</span>
                  <span className="flex-none text-muted">{tr(p.blockName)}{tr(", bed")}{p.bedSpan > 1 ? `s ${p.bedFrom}–${p.bedFrom + p.bedSpan - 1}` : ` ${p.bedFrom}`}{p.movesBlock ? tr(" · new block") : ""}</span>
                </li>
              ))}
            </ul>
          )}
          {preview.unplaced.length > 0 && (
            <details className="mt-2 text-xs">
              <summary className="cursor-pointer font-semibold text-clay">{preview.unplaced.length}{" "}{tr("could not be placed")}</summary>
              <ul className="mt-1 space-y-0.5">{preview.unplaced.map((u) => <li key={u.code}><strong>{u.code}</strong> — {tr(u.reason)}</li>)}</ul>
            </details>
          )}
          <div className="mt-3 flex gap-2">
            {preview.placements.length > 0 && <button type="button" className="btn btn-primary btn-sm" disabled={pending} onClick={apply}>{pending ? tr("Saving…") : tr("Apply")}</button>}
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPreview(null)}>{tr("Close")}</button>
          </div>
        </div>
      )}
    </div>
  );
}
