"use client";
import { useT } from "@/i18n/client";
import { newId } from "@/domain/id";
import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import { addLogAction, createTaskAction, recordHarvestAction, type OpResult } from "@/app/farms/[farmId]/ops-actions";
import { SubmitButton } from "./SubmitButton";

type Opt = { id: string; label: string };

/** At most 1280 px on the long side, as JPEG. Falls back to the original when the browser can't decode it. */
async function shrinkPhoto(file: File): Promise<File> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return file;
  const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", 0.8));
  return blob ? new File([blob], "photo.jpg", { type: "image/jpeg" }) : file;
}

function Status({ state }: { state: OpResult }) {
  const tr = useT();
  if (!state) return null;
  return state.error ? (
    <p role="alert" className="text-sm text-red-700">{tr(state.error)}</p>
  ) : (
    <p role="status" className="text-sm text-forest-700">{tr(state.ok)}</p>
  );
}

function useResetOnOk(state: OpResult) {
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) ref.current?.reset();
  }, [state]);
  return ref;
}

export function TaskForm({ farmId, today, members, batches, blocks }: { farmId: string; today: string; members: Opt[]; batches: Opt[]; blocks: Opt[] }) {
  const tr = useT();
  const [state, action] = useActionState(createTaskAction.bind(null, farmId), undefined);
  const ref = useResetOnOk(state);
  const [repeat, setRepeat] = useState(false);
  return (
    <form ref={ref} action={action} className="space-y-4">
      <div>
        <label className="label" htmlFor="t-title">{tr("What needs doing?")}</label>
        <input id="t-title" name="title" className="input" required maxLength={200} placeholder={tr("e.g. Check drip lines in Block A")} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="t-due">{tr("Due")}</label>
          <input id="t-due" name="dueOn" type="date" className="input" defaultValue={today} />
        </div>
        <div>
          <label className="label" htmlFor="t-who">{tr("Assign to")}</label>
          <select id="t-who" name="assignedTo" className="select">
            <option value="">{tr("Anyone")}</option>
            {members.map((m) => <option key={m.id} value={m.id}>{tr(m.label)}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="t-batch">{tr("Batch (optional)")}</label>
          <select id="t-batch" name="plantingId" className="select">
            <option value="">—</option>
            {batches.map((b) => <option key={b.id} value={b.id}>{tr(b.label)}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="t-block">{tr("Block (optional)")}</label>
          <select id="t-block" name="blockId" className="select">
            <option value="">—</option>
            {blocks.map((b) => <option key={b.id} value={b.id}>{tr(b.label)}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="t-est">{tr("Time needed, minutes (optional)")}</label>
          <input id="t-est" name="estimate" type="number" min={1} max={6000} className="input" placeholder={tr("e.g. 45")} />
        </div>
      </div>
      <div>
        <label className="label" htmlFor="t-details">{tr("Details (optional)")}</label>
        <textarea id="t-details" name="details" className="textarea" rows={3} placeholder={tr("Instructions for whoever does it")} />
      </div>
      <div className="rounded-xl bg-paper p-3">
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" checked={repeat} onChange={(e) => setRepeat(e.target.checked)} />{" "}{tr("Repeat this task")}</label>
        {repeat && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
            <label htmlFor="t-every">{tr("Every")}</label>
            <input id="t-every" name="repeatEvery" type="number" min={1} max={365} defaultValue={7} className="input w-20" />
            <span>{tr("days,")}</span>
            <label htmlFor="t-count">{tr("for")}</label>
            <input id="t-count" name="repeatCount" type="number" min={2} max={52} defaultValue={4} className="input w-20" />
            <span>{tr("times in total")}</span>
          </div>
        )}
      </div>
      <div className="flex items-center gap-3">
        <SubmitButton>{tr("Add task")}</SubmitButton>
        <Status state={state} />
      </div>
    </form>
  );
}

export function HarvestForm({ farmId, today, batches, defaultBatch }: { farmId: string; today: string; batches: Opt[]; defaultBatch?: string }) {
  const tr = useT();
  const [state, action] = useActionState(recordHarvestAction.bind(null, farmId), undefined);
  const ref = useResetOnOk(state);
  // A fresh key per form submission makes accidental double-submits harmless.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- new key after each completed submit
  const idem = useMemo(() => newId(), [state]);
  if (!batches.length) return <p className="text-sm text-muted">{tr("Add a planting batch in the workbook first — every harvest belongs to a batch.")}</p>;
  return (
    <form ref={ref} action={action} className="space-y-4">
      <input type="hidden" name="idem" value={idem} />
      <div>
        <label className="label" htmlFor="h-batch">{tr("Batch")}</label>
        <select id="h-batch" name="plantingId" className="select" required defaultValue={defaultBatch}>
          {batches.map((b) => <option key={b.id} value={b.id}>{tr(b.label)}</option>)}
        </select>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <label className="label" htmlFor="h-date">{tr("Date")}</label>
          <input id="h-date" name="harvestedOn" type="date" className="input" defaultValue={today} required />
        </div>
        <div>
          <label className="label" htmlFor="h-qty">{tr("Quantity")}</label>
          <input id="h-qty" name="quantity" inputMode="decimal" className="input" required placeholder={tr("e.g. 120")} />
        </div>
        <div>
          <label className="label" htmlFor="h-unit">{tr("Unit")}</label>
          <input id="h-unit" name="unit" className="input" required list="h-units" placeholder={tr("kg")} />
          <datalist id="h-units"><option value="kg" /><option value="crates" /><option value="bunches" /><option value="sacks" /><option value="pieces" /><option value="tonnes" /></datalist>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="h-grade">{tr("Grade (optional)")}</label>
          <input id="h-grade" name="grade" className="input" placeholder={tr("e.g. A, export, second")} />
        </div>
        <div>
          <label className="label" htmlFor="h-notes">{tr("Notes (optional)")}</label>
          <input id="h-notes" name="notes" className="input" />
        </div>
      </div>
      <div className="flex items-center gap-3">
        <SubmitButton>{tr("Record harvest")}</SubmitButton>
        <Status state={state} />
      </div>
    </form>
  );
}

export function LogForm({ farmId, today, batches, blocks, defaultBatch }: { farmId: string; today: string; batches: Opt[]; blocks: Opt[]; defaultBatch?: string }) {
  const tr = useT();
  const [state, action] = useActionState(addLogAction.bind(null, farmId), undefined);
  const ref = useResetOnOk(state);
  // The size note belongs to the photo chosen since the last save; it goes when the form is saved and reset.
  const [photo, setPhoto] = useState<{ note: string; since: OpResult } | null>(null);
  const photoNote = photo && photo.since === state ? photo.note : null;
  const setPhotoNote = (note: string | null) => setPhoto(note ? { note, since: state } : null);
  return (
    <form ref={ref} action={action} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="l-kind">{tr("Type")}</label>
          <select id="l-kind" name="kind" className="select" defaultValue="observation">
            <option value="observation">{tr("Observation — something I saw")}</option>
            <option value="watering">{tr("Watering done")}</option>
            <option value="feeding">{tr("Feeding / fertiliser done")}</option>
            <option value="spraying">{tr("Spraying done")}</option>
            <option value="problem">{tr("Problem")}</option>
            <option value="question">{tr("Question for the owner")}</option>
            <option value="other">{tr("Other")}</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="l-date">{tr("Date")}</label>
          <input id="l-date" name="loggedOn" type="date" className="input" defaultValue={today} required />
        </div>
        <div>
          <label className="label" htmlFor="l-batch">{tr("Batch (optional)")}</label>
          <select id="l-batch" name="plantingId" className="select" defaultValue={defaultBatch ?? ""}>
            <option value="">—</option>
            {batches.map((b) => <option key={b.id} value={b.id}>{tr(b.label)}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="l-block">{tr("Block (optional)")}</label>
          <select id="l-block" name="blockId" className="select">
            <option value="">—</option>
            {blocks.map((b) => <option key={b.id} value={b.id}>{tr(b.label)}</option>)}
          </select>
        </div>
      </div>
      <div>
        <label className="label" htmlFor="l-title">{tr("Title (optional)")}</label>
        <input id="l-title" name="title" className="input" maxLength={160} placeholder={tr("e.g. Irrigation line in B4 is leaking")} />
      </div>
      <div>
        <label className="label" htmlFor="l-note">{tr("What did you see or do?")}</label>
        <textarea id="l-note" name="note" className="textarea" rows={3} required maxLength={4000} />
      </div>
      <div>
        <label className="label" htmlFor="l-photo">{tr("Photo (optional)")}</label>
        <input
          id="l-photo"
          name="photo"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="block w-full text-sm file:mr-3 file:rounded-full file:border-0 file:bg-forest-700 file:px-4 file:py-2 file:font-semibold file:text-white"
          onChange={async (e) => {
            // Shrink on the device first, so a phone photo is a small upload on a farm connection.
            const input = e.currentTarget;
            const file = input.files?.[0];
            if (!file) return setPhotoNote(null);
            const small = await shrinkPhoto(file);
            const dt = new DataTransfer();
            dt.items.add(small);
            input.files = dt.files;
            setPhotoNote(`${Math.max(1, Math.round(small.size / 1024))} KB — saved with the note, visible to everyone on this farm.`);
          }}
        />
        {photoNote && <p className="hint">{tr(photoNote)}</p>}
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="needsOwner" />{" "}{tr("The owner needs to look at this")}</label>
      <div className="flex items-center gap-3">
        <SubmitButton>{tr("Save note")}</SubmitButton>
        <Status state={state} />
      </div>
    </form>
  );
}
