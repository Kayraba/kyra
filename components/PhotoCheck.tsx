"use client";
import { useT } from "@/i18n/client";
import { useState } from "react";
import { addLogAction } from "@/app/farms/[farmId]/ops-actions";

/** Shrinks a photo to at most 1600 px on the long side as JPEG, so uploads are small on farm connections. */
async function shrink(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return file;
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((res) => canvas.toBlob((b) => res(b ?? file), "image/jpeg", 0.85));
}

export function PhotoCheck({ farmId, batches, today }: { farmId: string; batches: { id: string; label: string }[]; today: string }) {
  const tr = useT();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [batch, setBatch] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  const send = async () => {
    if (!file) return;
    setBusy(true);
    setError(null);
    setAnswer(null);
    setSaved(null);
    try {
      const body = new FormData();
      body.append("photo", await shrink(file), "photo.jpg");
      body.append("note", note);
      body.append("plantingId", batch);
      body.append("consent", consent ? "yes" : "no");
      const r = await fetch(`/farms/${farmId}/photo`, { method: "POST", body });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "The photo check failed.");
      setAnswer(j.answer);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The photo check failed.");
    } finally {
      setBusy(false);
    }
  };

  const saveToLog = async () => {
    const fd = new FormData();
    fd.set("loggedOn", today);
    fd.set("kind", "question");
    fd.set("plantingId", batch);
    fd.set("note", `Photo check${note ? ` — "${note}"` : ""}:\n\n${answer}`.slice(0, 4000));
    const r = await addLogAction(farmId, undefined, fd);
    setSaved(r?.error ?? "Saved to the field log as a question for the owner.");
  };

  return (
    <div className="space-y-4">
      <div>
        <label className="label" htmlFor="ph-file">{tr("Photo of the plant")}</label>
        <input
          id="ph-file"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          capture="environment"
          className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-forest-700 file:px-4 file:py-2 file:font-semibold file:text-white"
          onChange={(e) => {
            const f = e.target.files?.[0] ?? null;
            setFile(f);
            setAnswer(null);
            if (preview) URL.revokeObjectURL(preview);
            setPreview(f ? URL.createObjectURL(f) : null);
          }}
        />
        <p className="hint">{tr("One clear close-up of the problem works best. On a phone this opens the camera.")}</p>
      </div>
      {preview && (
        // eslint-disable-next-line @next/next/no-img-element -- local preview of a file the user just picked
        <img src={preview} alt={tr("Selected plant")} className="max-h-64 rounded-xl border border-line object-contain" />
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="ph-batch">{tr("Batch (optional)")}</label>
          <select id="ph-batch" className="select" value={batch} onChange={(e) => setBatch(e.target.value)}>
            <option value="">—</option>
            {batches.map((b) => <option key={b.id} value={b.id}>{tr(b.label)}</option>)}
          </select>
        </div>
        <div><label className="label" htmlFor="ph-note">{tr("What are you worried about? (optional)")}</label><input id="ph-note" className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder={tr("e.g. yellow spots on leaves")} /></div>
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1" />
        <span>{tr("I agree to send this photo to Google Gemini to get an answer. Kyra does not store the photo.")}</span>
      </label>
      <button type="button" className="btn btn-primary" disabled={!file || !consent || busy} onClick={send}>{busy ? tr("Looking at the photo…") : tr("Check photo")}</button>
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{tr(error)}</p>}
      {answer && (
        <div className="rounded-xl border border-line bg-paper p-4">
          <p className="mb-2 chip chip-warn">{tr("Possibilities only — not a diagnosis")}</p>
          <div className="whitespace-pre-wrap text-sm leading-relaxed">{tr(answer)}</div>
          <button type="button" className="btn btn-secondary btn-sm mt-3" onClick={saveToLog}>{tr("Send to the owner (field log)")}</button>
          {saved && <p role="status" className="mt-2 text-sm">{tr(saved)}</p>}
        </div>
      )}
    </div>
  );
}
