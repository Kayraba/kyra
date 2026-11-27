"use client";
import { useT } from "@/i18n/client";
import type { T } from "@/i18n/core";
import { useState, useTransition } from "react";
import Link from "next/link";
import { CalendarCheck, CheckCircle2, Leaf, Sprout } from "lucide-react";
import { createScheduleTasksAction } from "@/app/farms/[farmId]/crop-actions";
import { addDays } from "@/domain/dates";
import { fmt } from "@/domain/fertiliser";
import type { ScheduleItem } from "@/server/cropbook";

const ICON = { milestone: Sprout, feed: Leaf, stage: CalendarCheck } as const;

function applyText(p: NonNullable<ScheduleItem["plan"]>, tr: T) {
  if (p.amount !== null && p.unit) return <><strong>{tr(fmt(p.amount))} {tr(p.unit)}</strong>{" "}{tr("of")}{" "}{tr(p.product)} <span className="text-muted">({tr(p.basis)})</span></>;
  if (p.rate) return <>{tr(p.product)}{" "}{tr("at")}{" "}{tr(p.rate)}. <span className="text-muted">{tr(p.basis)}</span></>;
  return <>{tr(p.product)}</>;
}

export function ScheduleList({ farmId, batchId, items, today, canManage, canRecord, estimated }: { farmId: string; batchId: string; items: ScheduleItem[]; today: string; canManage: boolean; canRecord: boolean; estimated: boolean }) {
  const tr = useT();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const missing = items.filter((i) => !i.past && !i.taskExists && !i.appliedOn).length;
  // Same window as the Fertiliser page offers for linking an application to a step.
  const from = addDays(today, -14);
  const soon = addDays(today, 14);
  if (!items.length) return <p className="card p-5 text-sm text-muted">{tr("Add a planting (or nursery sowing) date to see this batch's schedule.")}</p>;
  return (
    <div>
      {estimated && <p className="mb-2 text-xs text-muted">{tr("No nursery sowing date recorded — Kyra estimated it from the planting date minus the crop's nursery days.")}</p>}
      <ol className="card divide-y divide-line">
        {items.map((it) => {
          const I = ICON[it.kind];
          const feed = it.kind === "feed";
          const dim = it.past && (!feed || !!it.appliedOn);
          return (
            <li key={it.key} className={`flex gap-3 px-4 py-3 text-sm ${dim ? "bg-paper/60 text-muted" : ""}`}>
              <I aria-hidden="true" className={`mt-0.5 h-4 w-4 flex-none ${feed ? "text-clay" : "text-forest-600"}`} />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{tr(it.title)}</p>
                {it.details && <p className="whitespace-pre-line text-muted">{tr(it.details)}</p>}
                {it.plan && <p className={dim ? "" : "text-ink"}>{tr("Apply:")}{" "}{applyText(it.plan, tr)}</p>}
              </div>
              <div className="flex-none text-right">
                <p className="whitespace-nowrap">{tr.date(it.date)}</p>
                {it.appliedOn ? (
                  <p className="inline-flex items-center gap-1 text-xs font-medium text-forest-700"><CheckCircle2 className="h-3 w-3" aria-hidden="true" />{" "}{tr("applied")}{" "}{tr.date(it.appliedOn)}</p>
                ) : (
                  <>
                    {it.taskExists ? <p className="inline-flex items-center gap-1 text-xs text-forest-700"><CheckCircle2 className="h-3 w-3" aria-hidden="true" />{" "}{tr("task")}</p> : it.past ? <p className="text-xs text-muted">{feed ? tr("not recorded") : tr("past")}</p> : null}
                    {feed && canRecord && it.date >= from && it.date <= soon && (
                      <p><Link className="text-xs font-semibold text-forest-700 underline" href={`/farms/${farmId}/fertiliser?batch=${batchId}&step=${encodeURIComponent(`sched:${batchId}:${it.key}`)}#record`}>{tr("Record")}<span className="sr-only"> {tr(it.title)}{" "}{tr("of")}{" "}{tr.date(it.date)}</span></Link></p>
                    )}
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      {canManage && (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button type="button" className="btn btn-primary btn-sm" disabled={pending || !missing} onClick={() => start(async () => setMsg((await createScheduleTasksAction(farmId, batchId, ["milestone", "feed", "stage"])) ?? null))}>
            {pending ? tr("Adding…") : missing ? tr("Add {0} upcoming step{1} to tasks", [missing, missing === 1 ? "" : "s"]) : tr("All upcoming steps are tasks")}
          </button>
          {msg && <span role={msg.error ? "alert" : "status"} className={`text-sm ${msg.error ? "text-red-700" : "text-forest-700"}`}>{msg.error ?? tr(msg.ok)}</span>}
        </div>
      )}
    </div>
  );
}
