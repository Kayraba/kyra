"use client";
import { useT } from "@/i18n/client";
import { ArrowDown, ArrowUp } from "lucide-react";
import { useState, useTransition } from "react";
import { discardGuideDraftAction, publishGuideAction, saveGuideDraftAction, type GuideActionResult } from "@/app/farms/[farmId]/ops-actions";
import { ReschedulePreviewDialog } from "./ReschedulePreviewDialog";
import { SOURCES, SOURCE_LABEL } from "@/domain/guide-source";
import type { RescheduleDecisions, ReschedulePreview } from "@/server/reschedule";
import type { GuideStage, GuideTarget, GuideVersion } from "@/server/guide-core";

interface S {
  key: string;
  name: string;
  startsDay: string;
  instructions: string;
  workerChecks: string;
  askOwnerWhen: string;
  id?: string;
  source: string;
  sourceNote: string;
}
let n = 0;
const blank = (day = ""): S => ({ key: `s${n++}`, name: "", startsDay: day, instructions: "", workerChecks: "", askOwnerWhen: "", source: "", sourceNote: "" });
const row = (s: GuideStage): S => ({ key: `s${n++}`, id: s.id, name: s.name, startsDay: String(s.startsDay), instructions: s.instructions ?? "", workerChecks: s.workerChecks ?? "", askOwnerWhen: s.askOwnerWhen ?? "", source: s.source ?? "", sourceNote: s.sourceNote ?? "" });

/**
 * The guide editor. Changes are saved as a draft that workers never see; the owner publishes it as
 * the next version. `target` says whose guide this is: the crop's, or an override for a block or batch.
 */
export function StageEditor({ farmId, target, published, draft, canEdit, canPublish, startFrom }: { farmId: string; target: GuideTarget; published: GuideVersion | null; draft: GuideVersion | null; canEdit: boolean; canPublish: boolean; /** stages to start an override from */ startFrom?: GuideStage[] }) {
  const tr = useT();
  const [stages, setStages] = useState<S[]>(() => ((draft ?? published)?.stages ?? startFrom ?? []).map(row));
  const [preview, setPreview] = useState<ReschedulePreview | null>(null);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [pending, start] = useTransition();
  const set = (key: string, field: keyof S, v: string) => {
    setStages((ss) => ss.map((s) => (s.key === key ? { ...s, [field]: v } : s)));
    setDirty(true);
    setMsg(null);
  };
  const move = (i: number, d: number) => {
    setStages((ss) => {
      const a = [...ss];
      const [x] = a.splice(i, 1);
      a.splice(i + d, 0, x!);
      return a;
    });
    setDirty(true);
  };
  const payload = () => stages.filter((s) => s.name.trim() || s.instructions.trim()).map((s) => ({ id: s.id, name: s.name, startsDay: Number(s.startsDay), instructions: s.instructions, workerChecks: s.workerChecks, askOwnerWhen: s.askOwnerWhen, source: s.source || null, sourceNote: s.sourceNote }));
  const done = (r: GuideActionResult) => {
    setPreview(r?.preview ?? null);
    setMsg(r?.preview ? null : (r ?? null));
    if (r?.ok) setDirty(false);
  };
  const save = () => start(async () => done(await saveGuideDraftAction(farmId, target, payload())));
  const publish = (confirm?: RescheduleDecisions) => start(async () => done(await publishGuideAction(farmId, target, dirty || !draft ? payload() : null, confirm)));
  const nextVersion = draft?.version ?? (published?.version ?? 0) + 1;

  if (!canEdit && stages.length === 0) return <p className="card p-6 text-sm text-muted">{tr("The owner hasn't written a stage guide for this crop yet.")}</p>;

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-line bg-white px-4 py-3 text-sm">
        {published ? (
          <span>
            <span className="chip mr-2">{tr("Version")}{" "}{published.version}{" "}{tr("in use")}</span>
            {!published.reviewed ? <span className="text-clay">{tr("From the crop library — not reviewed by the owner yet.")}</span> : published.migrated ? <span className="text-muted">{tr("Written before versions were kept.")}</span> : <span className="text-muted">{tr("Published")}{" "}{published.published_at ? tr.date(published.published_at.slice(0, 10)) : ""}{published.published_by_name ? tr(" by {0}", [published.published_by_name]) : ""}.</span>}
          </span>
        ) : (
          <span className="text-muted">{tr("Nothing published yet — workers see no instructions from this guide.")}</span>
        )}
        {canEdit && draft && <span className="chip chip-warn">{tr("Draft of version")}{" "}{draft.version}{" "}{tr("— only owners and managers see it")}</span>}
      </div>
      {preview && <ReschedulePreviewDialog preview={preview} pending={pending} onCancel={() => setPreview(null)} onConfirm={(d) => publish(d)} />}
      {stages.length === 0 && (
        <div className="card mb-4 p-6 text-sm text-muted">
          <p className="font-semibold text-ink">{tr("No stages yet.")}</p>
          <p className="mt-1">{tr("Add a stage for each phase of growth you manage differently — for example establishment, flowering, fruit set, harvest. For each one, write what to do, what workers should check, and when they should come to you. Use your own words and your own experience; Kyra doesn't fill these in.")}</p>
        </div>
      )}
      <ol className="space-y-4">
        {stages.map((s, i) => (
          <li key={s.key} className="card p-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <span className="chip">{tr("Stage")}{" "}{i + 1}</span>
              {canEdit && (
                <div className="flex gap-1">
                  <button type="button" className="btn btn-ghost btn-sm" disabled={i === 0} onClick={() => move(i, -1)} aria-label={tr("Move stage {0} up", [i + 1])}><ArrowUp className="h-4 w-4" /></button>
                  <button type="button" className="btn btn-ghost btn-sm" disabled={i === stages.length - 1} onClick={() => move(i, 1)} aria-label={tr("Move stage {0} down", [i + 1])}><ArrowDown className="h-4 w-4" /></button>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => {
                      if (confirm(tr("Remove stage “{0}”? (Workers see the change only after it is published.)", [s.name || i + 1]))) {
                        setStages((ss) => ss.filter((x) => x.key !== s.key));
                        setDirty(true);
                      }
                    }}
                  >{tr("Remove")}</button>
                </div>
              )}
            </div>
            <div className="grid gap-4 sm:grid-cols-[1fr_180px]">
              <div>
                <label className="label" htmlFor={`${s.key}-name`}>{tr("Stage name")}</label>
                <input id={`${s.key}-name`} className="input" value={s.name} disabled={!canEdit} onChange={(e) => set(s.key, "name", e.target.value)} placeholder={tr("e.g. Flowering")} />
              </div>
              <div>
                <label className="label" htmlFor={`${s.key}-day`}>{tr("Starts on day")}</label>
                <input id={`${s.key}-day`} className="input" inputMode="numeric" value={s.startsDay} disabled={!canEdit} onChange={(e) => set(s.key, "startsDay", e.target.value)} placeholder="0" />
                <p className="hint">{tr("Days from sowing (0 = sowing day).")}</p>
              </div>
            </div>
            <div className="mt-4 grid gap-4 lg:grid-cols-3">
              <div>
                <label className="label" htmlFor={`${s.key}-ins`}>{tr("What to do")}</label>
                <textarea id={`${s.key}-ins`} className="textarea" rows={4} value={s.instructions} disabled={!canEdit} onChange={(e) => set(s.key, "instructions", e.target.value)} />
                <p className="hint">{tr("Your instructions for this stage: watering, feeding, pruning…")}</p>
              </div>
              <div>
                <label className="label" htmlFor={`${s.key}-chk`}>{tr("What workers should check")}</label>
                <textarea id={`${s.key}-chk`} className="textarea" rows={4} value={s.workerChecks} disabled={!canEdit} onChange={(e) => set(s.key, "workerChecks", e.target.value)} />
                <p className="hint">{tr("Things to look at on each visit.")}</p>
              </div>
              <div>
                <label className="label" htmlFor={`${s.key}-ask`}>{tr("When to ask you")}</label>
                <textarea id={`${s.key}-ask`} className="textarea" rows={4} value={s.askOwnerWhen} disabled={!canEdit} onChange={(e) => set(s.key, "askOwnerWhen", e.target.value)} />
                <p className="hint">{tr("Situations where workers must stop and ask before acting.")}</p>
              </div>
            </div>
            {(canEdit || s.source) && (
              <div className="mt-4 grid gap-3 rounded-xl bg-paper p-3 sm:grid-cols-[14rem_1fr]">
                <div>
                  <label className="label" htmlFor={`${s.key}-src`}>{tr("Where this comes from")}</label>
                  <select id={`${s.key}-src`} className="select" value={s.source} disabled={!canEdit} onChange={(e) => set(s.key, "source", e.target.value)}>
                    <option value="">{tr("Not said")}</option>
                    {SOURCES.map((x) => <option key={x} value={x}>{tr(SOURCE_LABEL[x])}</option>)}
                  </select>
                </div>
                <div>
                  <label className="label" htmlFor={`${s.key}-srcnote`}>{tr("Source note (optional)")}</label>
                  <input id={`${s.key}-srcnote`} className="input" value={s.sourceNote} disabled={!canEdit} maxLength={300} onChange={(e) => set(s.key, "sourceNote", e.target.value)} placeholder={tr("e.g. the report, the manual's page, or which block and year")} />
                </div>
              </div>
            )}
          </li>
        ))}
      </ol>
      {canEdit && (
        <div className="sticky bottom-4 mt-5 flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-white/95 p-3 shadow-lg backdrop-blur">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              const last = stages[stages.length - 1];
              setStages((ss) => [...ss, blank(last ? String(Number(last.startsDay || 0) + 14) : "0")]);
              setDirty(true);
            }}
          >{tr("+ Add stage")}</button>
          <button type="button" className="btn btn-secondary" onClick={save} disabled={!dirty || pending}>
            {pending ? tr("Saving…") : tr("Save draft")}
          </button>
          {canPublish ? (
            <button type="button" className="btn btn-primary" onClick={() => publish()} disabled={pending || (!dirty && !draft)}>{tr("Publish version")}{" "}{nextVersion}</button>
          ) : (
            <span className="text-xs text-muted">{tr("The owner publishes.")}</span>
          )}
          {draft && <button type="button" className="btn btn-ghost btn-sm" disabled={pending} onClick={() => confirm(tr("Throw the draft away? The published guide stays as it is.")) && start(async () => { done(await discardGuideDraftAction(farmId, target)); setStages(published?.stages.map(row) ?? []); })}>{tr("Discard draft")}</button>}
          <span className="text-sm text-muted" aria-live="polite">{msg?.error ? <span className="text-red-700">{msg.error}</span> : msg?.ok ?? (dirty ? tr("Unsaved changes") : "")}</span>
        </div>
      )}
    </div>
  );
}
