"use client";
import { useT } from "@/i18n/client";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, TriangleAlert } from "lucide-react";
import type { T } from "@/i18n/core";
import type { RescheduleDecisions, ReschedulePreview, TaskChange } from "@/server/reschedule";

const d = (x: string | null, tr: T) => (x ? tr.date(x) : tr("no date"));

function Row({ t, children }: { t: TaskChange; children?: React.ReactNode }) {
  const tr = useT();
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm">
      <span className="min-w-0 flex-1 basis-48">
        <span className="font-medium">{tr(t.title)}</span>
        {t.assignee && <span className="text-muted"> · {tr(t.assignee)}</span>}
      </span>
      {children}
    </li>
  );
}

/** Shown before a batch change is saved: what moves with it, what stays, and what you decide. */
export function ReschedulePreviewDialog({ preview, pending, onConfirm, onCancel }: { preview: ReschedulePreview; pending: boolean; onConfirm: (d: RescheduleDecisions) => void; onCancel: () => void }) {
  const tr = useT();
  const [review, setReview] = useState<Record<string, "move" | "keep">>({});
  const [obsolete, setObsolete] = useState<Record<string, "remove" | "keep" | "mark">>({});
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onCancel]);
  const moves = preview.batches.reduce((n, b) => n + b.move.length, 0);
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-4">
      <button type="button" aria-label={tr("Cancel")} className="fade-in absolute inset-0 bg-ink/40" onClick={onCancel} />
      <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="rs-title" className="page-in relative flex max-h-[90vh] w-full max-w-2xl flex-col rounded-t-2xl bg-white shadow-2xl outline-none sm:rounded-2xl">
        <div className="border-b border-line px-5 py-4">
          <h2 id="rs-title" className="section-title">{tr("Check what this change does")}</h2>
          <p className="mt-0.5 text-sm text-muted">{tr("Nothing is saved until you confirm.")}{" "}{moves > 0 ? tr("{0} task{1} will move with the batch.", [moves, moves === 1 ? "" : "s"]) : ""}</p>
        </div>
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {preview.stale && <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">{tr("Someone changed this batch or its tasks after your last preview. This is the up-to-date picture — check it again.")}</p>}
          {preview.warnings.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
              <p className="flex items-center gap-2 font-semibold"><TriangleAlert className="h-4 w-4" aria-hidden="true" />{" "}{tr("New warnings")}</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5">{preview.warnings.map((w) => <li key={w}>{tr(w)}</li>)}</ul>
            </div>
          )}
          {preview.batches.map((b) => (
            <section key={b.id} aria-label={tr("Batch {0}", [b.code])}>
              <h3 className="font-semibold text-forest-900">{tr("Batch")}{" "}{b.code}</h3>
              <ul className="mt-1 text-sm text-muted">
                {b.changes.map((c) => <li key={c}>{tr(c).replace(/\d{4}-\d{2}-\d{2}/g, (iso) => tr.date(iso))}</li>)}
                {b.harvest && <li>{tr("Harvest estimate:")}{" "}{d(b.harvest.before, tr)} → <strong className="text-ink">{d(b.harvest.after, tr)}</strong></li>}
                {!b.harvest && b.changes.length > 0 && <li>{tr("Harvest estimate: unchanged")}</li>}
              </ul>
              {b.move.length > 0 && (
                <div className="mt-3">
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">{tr("Will move")}</p>
                  <ul className="divide-y divide-line rounded-xl border border-line">
                    {b.move.map((t) => <Row key={t.taskId} t={t}><span className="flex items-center gap-1.5 whitespace-nowrap text-muted">{d(t.from, tr)} <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" /> <strong className="text-forest-800">{d(t.to, tr)}</strong></span></Row>)}
                  </ul>
                </div>
              )}
              {b.review.length > 0 && (
                <div className="mt-3">
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-clay">{tr("Your decision — Kyra can't tell if these dates were set on purpose")}</p>
                  <ul className="divide-y divide-line rounded-xl border border-amber-200">
                    {b.review.map((t) => (
                      <Row key={t.taskId} t={t}>
                        <label className="sr-only" htmlFor={`rv-${t.taskId}`}>{tr("What to do with")}{" "}{tr(t.title)}</label>
                        <select id={`rv-${t.taskId}`} className="select min-h-8 w-auto py-0.5 text-sm" value={review[t.taskId] ?? "keep"} onChange={(e) => setReview((r) => ({ ...r, [t.taskId]: e.target.value as "move" | "keep" }))}>
                          <option value="keep">{tr("Keep")}{" "}{d(t.from, tr)}</option>
                          <option value="move">{tr("Move to")}{" "}{d(t.to, tr)}</option>
                        </select>
                      </Row>
                    ))}
                  </ul>
                </div>
              )}
              {b.obsolete.length > 0 && (
                <div className="mt-3">
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-clay">{tr("No longer in this batch's schedule")}</p>
                  <ul className="divide-y divide-line rounded-xl border border-amber-200">
                    {b.obsolete.map((t) => (
                      <Row key={t.taskId} t={t}>
                        <label className="sr-only" htmlFor={`ob-${t.taskId}`}>{tr("What to do with")}{" "}{tr(t.title)}</label>
                        <select id={`ob-${t.taskId}`} className="select min-h-8 w-auto py-0.5 text-sm" value={obsolete[t.taskId] ?? "mark"} onChange={(e) => setObsolete((r) => ({ ...r, [t.taskId]: e.target.value as "remove" | "keep" | "mark" }))}>
                          <option value="mark">{tr("Mark as no longer planned")}</option>
                          <option value="remove">{tr("Remove the task")}</option>
                          <option value="keep">{tr("Keep as an ordinary task")}</option>
                        </select>
                      </Row>
                    ))}
                  </ul>
                </div>
              )}
              {b.keep.length > 0 && (
                <div className="mt-3">
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">{tr("Stay as they are")}</p>
                  <ul className="divide-y divide-line rounded-xl border border-line">
                    {b.keep.map((t) => <Row key={t.taskId} t={t}><span className="whitespace-nowrap text-muted">{d(t.from, tr)} · {t.reason === "done" ? tr("already done") : tr("moved by hand")}</span></Row>)}
                  </ul>
                </div>
              )}
              {b.block && <p className="mt-3 text-sm text-muted">{tr("Open schedule tasks for this batch will point to")}{" "}<strong className="text-ink">{b.block.after ?? tr("no block")}</strong>{" "}{tr("instead of")}{" "}{b.block.before ?? tr("no block")}.</p>}
            </section>
          ))}
          <p className="text-xs text-muted">{tr("Tasks you added yourself and finished tasks are never changed.")}</p>
        </div>
        <div className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3">
          <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={pending}>{tr("Cancel")}</button>
          <button type="button" className="btn btn-primary" disabled={pending} onClick={() => onConfirm({ token: preview.token, review, obsolete })}>{pending ? tr("Saving…") : tr("Confirm and save")}</button>
        </div>
      </div>
    </div>
  );
}
