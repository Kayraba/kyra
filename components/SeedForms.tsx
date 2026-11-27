"use client";
import { useT } from "@/i18n/client";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { addSeedLotAction, adjustSeedLotAction, archiveSeedLotAction, type PlanResult } from "@/app/farms/[farmId]/plan-actions";
import { SubmitButton } from "./SubmitButton";
import { toast } from "./Toaster";

type Opt = { id: string; label: string };

function Status({ state }: { state: PlanResult }) {
  const tr = useT();
  if (!state?.error) return null;
  return <p role="alert" className="text-sm text-red-700">{tr(state.error)}</p>;
}

export function SeedLotForm({ farmId, crops, today }: { farmId: string; crops: Opt[]; today: string }) {
  const tr = useT();
  const [state, action] = useActionState(addSeedLotAction.bind(null, farmId), undefined);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) {
      ref.current?.reset();
      toast({ message: state.ok });
    }
  }, [state]);
  return (
    <form ref={ref} action={action} className="space-y-4">
      <div>
        <label className="label" htmlFor="sl-crop">{tr("Crop")}</label>
        <select id="sl-crop" name="cropId" className="select" required defaultValue="">
          <option value="" disabled>{tr("Choose a crop…")}</option>
          {crops.map((c) => <option key={c.id} value={c.id}>{tr(c.label)}</option>)}
        </select>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="sl-sup">{tr("Supplier")}</label>
          <input id="sl-sup" name="supplier" className="input" maxLength={120} placeholder={tr("Who you bought it from")} />
        </div>
        <div>
          <label className="label" htmlFor="sl-lot">{tr("Lot number")}</label>
          <input id="sl-lot" name="lotNumber" className="input" maxLength={80} placeholder={tr("From the packet")} />
        </div>
        <div>
          <label className="label" htmlFor="sl-qty">{tr("Quantity received")}</label>
          <input id="sl-qty" name="quantity" className="input" inputMode="decimal" placeholder={tr("e.g. 5000")} />
        </div>
        <div>
          <label className="label" htmlFor="sl-unit">{tr("Counted in")}</label>
          <select id="sl-unit" name="unit" className="select" defaultValue="seeds">
            <option value="seeds">{tr("Seeds")}</option>
            <option value="g">{tr("Grams")}</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="sl-bought">{tr("Purchase date")}</label>
          <input id="sl-bought" name="purchasedOn" type="date" className="input" defaultValue={today} />
        </div>
        <div>
          <label className="label" htmlFor="sl-exp">{tr("Expiry date")}</label>
          <input id="sl-exp" name="expiresOn" type="date" className="input" />
        </div>
      </div>
      <fieldset className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        <legend className="label">{tr("Traits")}</legend>
        <label className="flex items-center gap-2"><input type="checkbox" name="organic" />{" "}{tr("Certified organic")}</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="treated" />{" "}{tr("Treated")}</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="pelleted" />{" "}{tr("Pelleted")}</label>
      </fieldset>
      <div>
        <label className="label" htmlFor="sl-notes">{tr("Notes (optional)")}</label>
        <textarea id="sl-notes" name="notes" className="textarea" rows={2} maxLength={1000} />
      </div>
      <div className="flex items-center gap-3">
        <SubmitButton>{tr("Add lot")}</SubmitButton>
        <Status state={state} />
      </div>
    </form>
  );
}

export function AdjustStock({ farmId, lotId, unit, today, label }: { farmId: string; lotId: string; unit: string; today: string; label: string }) {
  const tr = useT();
  const [state, action] = useActionState(adjustSeedLotAction.bind(null, farmId, lotId), undefined);
  // Open until a save succeeds: the form remembers which result it was opened after.
  const [openedAfter, setOpenedAfter] = useState<{ result: PlanResult } | null>(null);
  const open = !!openedAfter && !(state?.ok && state !== openedAfter.result);
  const setOpen = (v: boolean) => setOpenedAfter(v ? { result: state } : null);
  const [pending, start] = useTransition();
  useEffect(() => {
    if (state?.ok) toast({ message: state.ok, detail: tr("Movement logged in the lot's ledger.") });
  }, [state, tr]);
  if (!open)
    return (
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOpen(true)}>{tr("Adjust stock")}<span className="sr-only">{" "}{tr("for")}{" "}{tr(label)}</span></button>
        <button
          type="button"
          className="btn btn-ghost btn-sm text-muted"
          disabled={pending}
          onClick={() => confirm(tr("Remove {0} from the inventory? Its history is kept in backups.", [label])) && start(async () => { const r = await archiveSeedLotAction(farmId, lotId); toast(r?.error ? { message: r.error, tone: "error" } : { message: tr("Lot removed from the inventory.") }); })}
        >{tr("Remove")}<span className="sr-only"> {tr(label)}</span>
        </button>
      </div>
    );
  return (
    <form action={action} className="rounded-xl bg-paper p-3">
      <div className="grid gap-3 sm:grid-cols-[1.2fr_1fr_1fr]">
        <div>
          <label className="label" htmlFor={`adj-kind-${lotId}`}>{tr("What happened")}</label>
          <select id={`adj-kind-${lotId}`} name="kind" className="select" defaultValue="purchase">
            <option value="purchase">{tr("Seeds received (+)")}</option>
            <option value="seeding">{tr("Seeds used (−)")}</option>
            <option value="adjustment">{tr("Count correction (±)")}</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor={`adj-n-${lotId}`}>{tr("Amount (")}{tr(unit)})</label>
          <input id={`adj-n-${lotId}`} name="change" className="input" inputMode="decimal" required placeholder={tr("e.g. 2000")} />
        </div>
        <div>
          <label className="label" htmlFor={`adj-d-${lotId}`}>{tr("Date")}</label>
          <input id={`adj-d-${lotId}`} name="movedOn" type="date" className="input" defaultValue={today} />
        </div>
      </div>
      <div className="mt-3">
        <label className="label" htmlFor={`adj-note-${lotId}`}>{tr("Note (optional)")}</label>
        <input id={`adj-note-${lotId}`} name="note" className="input" maxLength={300} />
      </div>
      <div className="mt-3 flex items-center gap-2">
        <SubmitButton className="btn btn-primary btn-sm">{tr("Save")}</SubmitButton>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>{tr("Cancel")}</button>
        <Status state={state} />
      </div>
    </form>
  );
}
