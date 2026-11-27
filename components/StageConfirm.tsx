"use client";
import { useT } from "@/i18n/client";
import { useState, useTransition } from "react";
import { confirmStageAction, withdrawConfirmationAction } from "@/app/farms/[farmId]/ops-actions";

/** The owner or a manager records the stage they actually saw; the calendar estimate stays visible beside it. */
export function StageConfirm({ farmId, batchId, stages, current, confirmed }: { farmId: string; batchId: string; stages: { id: string; name: string }[]; current: string | null; confirmed: boolean }) {
  const tr = useT();
  const [stage, setStage] = useState(current ?? stages[0]?.id ?? "");
  const [seen, setSeen] = useState("");
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [pending, start] = useTransition();
  if (!stages.length) return null;
  return (
    <form
      className="mt-3 grid gap-3 rounded-xl bg-paper p-3 sm:grid-cols-[12rem_1fr_auto] sm:items-end"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await confirmStageAction(farmId, batchId, stage, seen);
          setMsg(r ?? null);
          if (r?.ok) setSeen("");
        });
      }}
    >
      <div>
        <label className="label" htmlFor="sc-stage">{tr("Stage you saw")}</label>
        <select id="sc-stage" className="select" value={stage} onChange={(e) => setStage(e.target.value)}>{stages.map((s) => <option key={s.id} value={s.id}>{tr(s.name)}</option>)}</select>
      </div>
      <div>
        <label className="label" htmlFor="sc-seen">{tr("What you saw")}</label>
        <input id="sc-seen" className="input" value={seen} onChange={(e) => setSeen(e.target.value)} required maxLength={2000} placeholder={tr("e.g. first flowers open on most plants")} />
      </div>
      <button type="submit" className="btn btn-primary" disabled={pending}>{pending ? tr("Saving…") : tr("Confirm stage")}</button>
      <div className="flex flex-wrap items-center gap-3 text-sm sm:col-span-3">
        {confirmed && <button type="button" className="font-medium text-forest-700 underline" disabled={pending} onClick={() => start(async () => setMsg((await withdrawConfirmationAction(farmId, batchId)) ?? null))}>{tr("Go back to the calendar estimate")}</button>}
        {msg && <span role={msg.error ? "alert" : "status"} className={msg.error ? "text-red-700" : "text-forest-700"}>{msg.error ?? tr(msg.ok)}</span>}
      </div>
    </form>
  );
}
