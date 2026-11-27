"use client";
import { useT } from "@/i18n/client";
import { Check, Clock, MapPin } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { setTaskDoneAction, setTaskEstimateAction } from "@/app/farms/[farmId]/ops-actions";
import { CropArt } from "./CropArt";
import { toast } from "./Toaster";
import type { ArtKind } from "@/domain/library";
import { formatMinutes } from "@/domain/time";

export interface BoardTask {
  id: string;
  title: string;
  status: "open" | "done";
  due_on: string | null;
  assignee_name: string | null;
  batch_code: string | null;
  planting_id: string | null;
  block_name: string | null;
  crop_name?: string | null;
  art?: string | null;
  estimate_minutes?: number | null;
}

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
const CHOICES = [5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 360, 480];

/** One task on the week board: tick it off, see where and how long, set the time needed. */
export function BoardCard({ farmId, task, overdue, canComplete, canManage }: { farmId: string; task: BoardTask; overdue?: boolean; canComplete: boolean; canManage: boolean }) {
  const tr = useT();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const done = task.status === "done";
  const toggle = () =>
    start(async () => {
      const r = await setTaskDoneAction(farmId, task.id, !done);
      setErr(r?.error ?? null);
      if (r?.error || done) return;
      const [, ...rest] = (r?.ok ?? "").split(". ");
      toast({
        message: tr("Done: {0}", [task.title]),
        detail: rest.join(". ") || tr("The plan and the crew are up to date."),
        undo: async () => {
          const u = await setTaskDoneAction(farmId, task.id, false);
          if (u?.error) toast({ message: u.error, tone: "error" });
        },
      });
    });
  const est = task.estimate_minutes ?? null;
  return (
    <li className={`board-card ${done ? "is-done" : ""} ${overdue ? "is-overdue" : ""} ${pending ? "opacity-60" : ""}`}>
      <div className="flex items-start gap-2">
        {canComplete && (
          <button type="button" onClick={toggle} disabled={pending} aria-label={done ? tr("Reopen “{0}”", [task.title]) : tr("Mark “{0}” done", [task.title])} className={`board-check ${done ? "is-on" : ""}`}>
            {done && <Check className="pop h-3 w-3" strokeWidth={3.5} />}
          </button>
        )}
        <div className="min-w-0 flex-1">
          {(task.crop_name || task.batch_code) && (
            <p className="flex items-center gap-1 truncate text-[0.7rem] font-semibold text-forest-700">
              {task.art && <CropArt kind={task.art as ArtKind} stage={4} size={16} title="" />}
              {task.planting_id ? <Link href={`/farms/${farmId}/batches/${task.planting_id}`} className="truncate hover:underline">{[task.crop_name, task.batch_code].filter(Boolean).join(" · ")}</Link> : tr(task.crop_name)}
            </p>
          )}
          <p className={`text-[0.82rem] font-semibold leading-snug ${done ? "text-muted line-through" : "text-ink"}`}>{tr(task.title)}</p>
        </div>
      </div>
      <div className="mt-2 flex items-center gap-1.5 text-[0.7rem] text-muted">
        {task.block_name && <span className="inline-flex min-w-0 items-center gap-0.5"><MapPin className="h-3 w-3 flex-none" aria-hidden="true" /><span className="truncate">{tr(task.block_name)}</span></span>}
        <span className="ml-auto inline-flex flex-none items-center gap-1">
          {canManage && !done ? (
            <label className="board-est">
              <Clock className="h-3 w-3" aria-hidden="true" />
              <span className="sr-only">{tr("Time needed for “")}{tr(task.title)}”</span>
              <select
                value={est ?? ""}
                disabled={pending}
                onChange={(e) => {
                  const v = e.target.value;
                  start(async () => setErr((await setTaskEstimateAction(farmId, task.id, v))?.error ?? null));
                }}
              >
                <option value="">{tr("Time?")}</option>
                {[...new Set([...(est ? [est] : []), ...CHOICES])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{formatMinutes(m)}</option>)}
              </select>
            </label>
          ) : est ? (
            <span className="inline-flex items-center gap-0.5 tabular"><Clock className="h-3 w-3" aria-hidden="true" />{formatMinutes(est)}</span>
          ) : null}
          {task.assignee_name && <span className="board-who" title={tr(task.assignee_name)}><span className="sr-only">{tr("Assigned to")}{" "}{tr(task.assignee_name)}</span><span aria-hidden="true">{tr(initials(task.assignee_name))}</span></span>}
        </span>
      </div>
      {err && <p role="alert" className="mt-1 text-xs text-red-700">{tr(err)}</p>}
    </li>
  );
}
