"use client";
import { useT } from "@/i18n/client";
import { Check, MapPin, User, X } from "lucide-react";
import { useState, useTransition } from "react";
import Link from "next/link";
import { setTaskDoneAction, deleteTaskAction, keepTaskAction } from "@/app/farms/[farmId]/ops-actions";
import { rescheduleTaskAction } from "@/app/farms/[farmId]/crop-actions";
import { toast } from "./Toaster";

export interface TaskView {
  id: string;
  title: string;
  details: string | null;
  due_on: string | null;
  status: "open" | "done";
  assignee_name: string | null;
  batch_code: string | null;
  planting_id: string | null;
  block_name: string | null;
  done_by_name?: string | null;
  completion_note?: string | null;
  source_key?: string | null;
  schedule_state?: string | null;
}

const FEED_STEP = /^sched:[0-9a-f-]{36}:feed:/i;

export function TaskItem({ farmId, task, today, canComplete, canManage, canRecord }: { farmId: string; task: TaskView; today: string; canComplete: boolean; canManage?: boolean; canRecord?: boolean }) {
  const tr = useT();
  const [pending, start] = useTransition();
  const [note, setNote] = useState("");
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [full, setFull] = useState(false);
  const long = !!task.details && (task.details.length > 110 || task.details.includes("\n"));
  const overdue = task.status === "open" && task.due_on && task.due_on < today;
  const done = task.status === "done";
  const toggle = (d: boolean) =>
    start(async () => {
      const r = await setTaskDoneAction(farmId, task.id, d, note);
      setErr(r?.error ?? null);
      if (r?.error) return;
      setOpen(false);
      if (d) {
        const [, ...rest] = (r?.ok ?? "").split(". ");
        toast({
          message: tr("Done: {0}", [task.title]),
          detail: rest.join(". ") || (task.batch_code ? tr("Batch {0} and the plan are up to date.", [task.batch_code]) : tr("The plan and the crew are up to date.")),
          undo: async () => {
            const u = await setTaskDoneAction(farmId, task.id, false);
            if (u?.error) toast({ message: u.error, tone: "error" });
          },
        });
      }
    });
  return (
    <li className={`card p-4 transition-opacity ${pending ? "opacity-70" : ""}`}>
      <div className="flex items-start gap-3">
        {canComplete && (
          <button
            type="button"
            onClick={() => (done ? toggle(false) : setOpen((o) => !o))}
            disabled={pending}
            aria-label={done ? tr("Reopen “{0}”", [task.title]) : tr("Mark “{0}” done", [task.title])}
            className={`mt-0.5 flex h-6 w-6 flex-none items-center justify-center rounded-full border-2 transition-colors ${done ? "border-forest-600 bg-forest-600 text-white" : "border-[#c2cbbf] hover:border-forest-500 hover:bg-forest-50"}`}
          >
            {done && <Check className="pop h-3.5 w-3.5" strokeWidth={3.5} />}
          </button>
        )}
        <div className="min-w-0 flex-1">
          <p className={`font-semibold leading-snug ${done ? "text-muted line-through" : "text-ink"}`}>{tr(task.title)}</p>
          <div className="mt-1 flex flex-wrap gap-1.5 text-xs">
            {task.due_on && <span className={overdue ? "chip chip-danger" : "chip chip-muted"}>{overdue ? tr("Overdue · ") : tr("Due ")}{tr.date(task.due_on)}</span>}
            {task.assignee_name && <span className="chip chip-muted"><User className="h-3 w-3" aria-hidden="true" /> {tr(task.assignee_name)}</span>}
            {task.batch_code && task.planting_id && (
              <Link href={`/farms/${farmId}/batches/${task.planting_id}`} className="chip hover:underline">{tr("Batch")}{" "}{task.batch_code}</Link>
            )}
            {task.block_name && <span className="chip chip-muted"><MapPin className="h-3 w-3" aria-hidden="true" /> {tr(task.block_name)}</span>}
          </div>
          {!done && task.schedule_state === "obsolete" && (
            <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-950">
              <span className="font-semibold">{tr("No longer in the batch's plan.")}</span>
              {canManage && (
                <>
                  <button type="button" className="font-semibold underline" disabled={pending} onClick={() => start(async () => setErr((await keepTaskAction(farmId, task.id))?.error ?? null))}>{tr("Keep as an ordinary task")}</button>
                  <button type="button" className="font-semibold underline" disabled={pending} onClick={() => start(async () => setErr((await deleteTaskAction(farmId, task.id))?.error ?? null))}>{tr("Remove")}</button>
                </>
              )}
            </div>
          )}
          {task.details && (
            <div className="mt-2 text-sm text-muted">
              <p className={`whitespace-pre-line ${long && !full ? "clamp-2" : ""}`}>{tr(task.details)}</p>
              {long && <button type="button" className="mt-0.5 text-xs font-semibold text-forest-700 hover:underline" aria-expanded={full} onClick={() => setFull((f) => !f)}>{full ? tr("Show less") : tr("Show more")}</button>}
            </div>
          )}
          {!done && canRecord && task.planting_id && task.source_key && FEED_STEP.test(task.source_key) && (
            <p className="mt-2">
              <Link className="btn btn-secondary btn-sm" href={`/farms/${farmId}/fertiliser?batch=${task.planting_id}&step=${encodeURIComponent(task.source_key)}#record`}>{tr("Record what was applied")}<span className="sr-only">{" "}{tr("for “")}{tr(task.title)}”</span>
              </Link>

            </p>
          )}
          {done && (task.done_by_name || task.completion_note) && (
            <p className="mt-2 text-xs text-muted">{tr("Done")}{task.done_by_name ? tr(" by {0}", [task.done_by_name]) : ""}{task.completion_note ? ` — “${task.completion_note}”` : ""}</p>
          )}
          {open && !done && (
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <label className="sr-only" htmlFor={`note-${task.id}`}>{tr("Note (optional)")}</label>
              <input id={`note-${task.id}`} className="input" placeholder={tr("Optional note, e.g. what you found")} value={note} onChange={(e) => setNote(e.target.value)} />
              <button type="button" className="btn btn-primary" disabled={pending} onClick={() => toggle(true)}>
                {pending ? tr("Saving…") : tr("Mark done")}
              </button>
            </div>
          )}
          {canManage && !done && (
            <label className="mt-2 inline-flex items-center gap-2 text-xs text-muted">{tr("Move to")}<input
                type="date"
                className="input min-h-8 w-40 py-0.5 text-xs"
                defaultValue={task.due_on ?? ""}
                aria-label={tr("Move “{0}” to date", [task.title])}
                onChange={(e) => {
                  const v = e.target.value;
                  if (v) start(async () => setErr((await rescheduleTaskAction(farmId, task.id, v))?.error ?? null));
                }}
              />
            </label>
          )}
          {err && <p role="alert" className="mt-2 text-sm text-red-700">{tr(err)}</p>}
        </div>
        {canManage && (
          <button
            type="button"
            className="btn btn-ghost btn-sm text-muted"
            disabled={pending}
            onClick={() => confirm(tr("Delete task “{0}”?", [task.title])) && start(async () => void (await deleteTaskAction(farmId, task.id)))}
            aria-label={tr("Delete “{0}”", [task.title])}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>
    </li>
  );
}
