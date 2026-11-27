"use client";
import { useT } from "@/i18n/client";
import { useState, useTransition } from "react";
import { assignBlockAction } from "@/app/farms/[farmId]/crop-actions";
import { ReschedulePreviewDialog } from "./ReschedulePreviewDialog";
import type { RescheduleDecisions, ReschedulePreview } from "@/server/reschedule";

export function PlaceBatch({ farmId, batchId, code, blocks }: { farmId: string; batchId: string; code: string; blocks: { id: string; name: string }[] }) {
  const tr = useT();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const [block, setBlock] = useState("");
  const [preview, setPreview] = useState<ReschedulePreview | null>(null);
  const place = (blockId: string, confirm?: RescheduleDecisions) =>
    start(async () => {
      const r = await assignBlockAction(farmId, batchId, blockId, confirm);
      setErr(r?.error ?? null);
      setPreview(r?.preview ?? null);
      if (!r?.preview && !r?.error) setBlock("");
    });
  return (
    <span className="inline-flex items-center gap-2">
      <label className="sr-only" htmlFor={`place-${batchId}`}>{tr("Block for")}{" "}{tr(code)}</label>
      <select id={`place-${batchId}`} className="select min-h-8 w-40 py-0.5 text-sm" value={block} disabled={pending} onChange={(e) => { setBlock(e.target.value); if (e.target.value) place(e.target.value); }}>
        <option value="">{tr("Place in…")}</option>
        {blocks.map((b) => <option key={b.id} value={b.id}>{tr(b.name)}</option>)}
      </select>
      {err && <span role="alert" className="text-xs text-red-700">{tr(err)}</span>}
      {preview && <ReschedulePreviewDialog preview={preview} pending={pending} onCancel={() => { setPreview(null); setBlock(""); }} onConfirm={(d) => place(block, d)} />}
    </span>
  );
}
