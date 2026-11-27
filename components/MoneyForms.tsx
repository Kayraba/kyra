"use client";
import { useT } from "@/i18n/client";
import { X } from "lucide-react";
import { newId } from "@/domain/id";
import { useActionState, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createSaleAction, customerAction, expenseAction, paymentAction, cancelSaleAction, deleteExpenseAction, type Result } from "@/app/farms/[farmId]/more-actions";
import { lineTotal, parseMoney } from "@/domain/money";
import { SubmitButton } from "./SubmitButton";

type Opt = { id: string; label: string };
const Status = ({ s }: { s: Result }) =>
  {
  const tr = useT();
  return s?.error ? <p role="alert" className="text-sm text-red-700">{tr(s.error)}</p> : s?.ok ? <p role="status" className="text-sm text-forest-700">{tr(s.ok)}</p> : null;
};

interface Line { key: number; cropOrBatch: string; description: string; quantity: string; unit: string; unitPrice: string }
let k = 0;
const blank = (): Line => ({ key: k++, cropOrBatch: "", description: "", quantity: "", unit: "kg", unitPrice: "" });

export function SaleForm({ farmId, currency, today, customers, crops, batches }: { farmId: string; currency: string; today: string; customers: Opt[]; crops: Opt[]; batches: Opt[] }) {
  const tr = useT();
  const router = useRouter();
  const [lines, setLines] = useState<Line[]>([blank()]);
  const [soldOn, setSoldOn] = useState(today);
  const [customerId, setCustomerId] = useState("");
  const [paid, setPaid] = useState("");
  const [notes, setNotes] = useState("");
  const [key, setKey] = useState(() => newId());
  const [result, setResult] = useState<Result>(undefined);
  const [pending, start] = useTransition();
  const set = (i: number, f: keyof Line, v: string) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, [f]: v } : l)));
  const computed = useMemo(
    () =>
      lines.map((l) => {
        const price = l.unitPrice.trim() ? parseMoney(l.unitPrice, currency) : null;
        const qty = l.quantity.trim().replace(",", ".");
        if (price === null || !/^\d+(\.\d{1,3})?$/.test(qty)) return null;
        try {
          return { price, total: lineTotal(qty, price) };
        } catch {
          return null;
        }
      }),
    [lines, currency],
  );
  const total = computed.reduce((s, c) => s + (c?.total ?? 0), 0);
  const submit = () =>
    start(async () => {
      const r = await createSaleAction(farmId, {
        soldOn,
        customerId,
        paid,
        notes,
        idempotencyKey: key,
        lines: lines.map((l) => ({
          description: l.description,
          cropId: l.cropOrBatch.startsWith("c:") ? l.cropOrBatch.slice(2) : undefined,
          plantingId: l.cropOrBatch.startsWith("p:") ? l.cropOrBatch.slice(2) : undefined,
          quantity: l.quantity,
          unit: l.unit,
          unitPrice: l.unitPrice,
        })),
      });
      setResult(r);
      if (r?.ok) {
        setLines([blank()]);
        setPaid("");
        setNotes("");
        setKey(newId());
        router.refresh();
      }
    });
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div><label className="label" htmlFor="s-date">{tr("Date")}</label><input id="s-date" type="date" className="input" value={soldOn} onChange={(e) => setSoldOn(e.target.value)} required /></div>
        <div>
          <label className="label" htmlFor="s-cust">{tr("Customer (optional)")}</label>
          <select id="s-cust" className="select" value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
            <option value="">—</option>
            {customers.map((c) => <option key={c.id} value={c.id}>{tr(c.label)}</option>)}
          </select>
        </div>
      </div>
      <fieldset className="space-y-3">
        <legend className="label">{tr("What was sold")}</legend>
        {lines.map((l, i) => (
          <div key={l.key} className="rounded-xl border border-line bg-paper/60 p-3">
            <p className="mb-2 text-xs font-semibold text-muted">{tr("Line")}{" "}{i + 1}</p>
            <div className="grid gap-2">
              <div>
                <label className="sr-only" htmlFor={`l${l.key}-crop`}>{tr("Line")}{" "}{i + 1}{" "}{tr("crop or batch")}</label>
                <select id={`l${l.key}-crop`} className="select" value={l.cropOrBatch} onChange={(e) => set(i, "cropOrBatch", e.target.value)}>
                  <option value="">{tr("Crop or batch (optional)")}</option>
                  <optgroup label={tr("Batches")}>{batches.map((b) => <option key={b.id} value={`p:${b.id}`}>{tr(b.label)}</option>)}</optgroup>
                  <optgroup label={tr("Crops")}>{crops.map((c) => <option key={c.id} value={`c:${c.id}`}>{tr(c.label)}</option>)}</optgroup>
                </select>
              </div>
              <div><label className="sr-only" htmlFor={`l${l.key}-desc`}>{tr("Line")}{" "}{i + 1}{" "}{tr("description")}</label><input id={`l${l.key}-desc`} className="input" placeholder={tr("Description (blank = crop name)")} value={l.description} onChange={(e) => set(i, "description", e.target.value)} /></div>
            </div>
            <div className="mt-2 grid grid-cols-[1fr_0.8fr_1.4fr] items-end gap-2">
              <div><span aria-hidden="true" className="text-xs text-muted">{tr("Quantity")}</span><input id={`l${l.key}-qty`} aria-label={tr("Line {0} quantity", [i + 1])} className="input" inputMode="decimal" value={l.quantity} onChange={(e) => set(i, "quantity", e.target.value)} /></div>
              <div><span aria-hidden="true" className="text-xs text-muted">{tr("Unit")}</span><input id={`l${l.key}-unit`} aria-label={tr("Line {0} unit", [i + 1])} className="input" value={l.unit} onChange={(e) => set(i, "unit", e.target.value)} /></div>
              <div><span aria-hidden="true" className="text-xs text-muted">{tr("Price per unit (")}{tr(currency)})</span><input id={`l${l.key}-price`} aria-label={tr("Line {0} price per unit ({1})", [i + 1, currency])} className="input" inputMode="decimal" value={l.unitPrice} onChange={(e) => set(i, "unitPrice", e.target.value)} /></div>
              <div className="col-span-3 flex items-center justify-between gap-2">
                <span className="text-sm font-semibold" aria-live="polite">
                  {computed[i] ? tr.money(computed[i]!.total, currency) : l.unitPrice || l.quantity ? <span className="text-red-700">{tr("check amounts")}</span> : ""}
                </span>
                {lines.length > 1 && <button type="button" className="btn btn-ghost btn-sm" aria-label={tr("Remove line {0}", [i + 1])} onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}><X className="h-4 w-4" /></button>}
              </div>
            </div>
            {computed[i] && <p className="hint">{tr("Read as")}{" "}{tr.money(computed[i]!.price, currency)}{" "}{tr("per")}{" "}{l.unit || tr("unit")}.</p>}
          </div>
        ))}
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setLines((ls) => [...ls, blank()])}>{tr("+ Line")}</button>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <div><label className="label" htmlFor="s-paid">{tr("Already paid (")}{tr(currency)})</label><input id="s-paid" className="input" inputMode="decimal" value={paid} onChange={(e) => setPaid(e.target.value)} placeholder="0" /><p className="hint">{tr("Leave empty if they will pay later.")}</p></div>
        <div><label className="label" htmlFor="s-notes">{tr("Notes")}</label><input id="s-notes" className="input" value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <p className="text-lg">{tr("Total")}{" "}<strong>{tr.money(total, currency)}</strong></p>
        <button className="btn btn-primary" type="submit" disabled={pending}>{pending ? tr("Saving…") : tr("Save sale")}</button>
      </div>
      <Status s={result} />
    </form>
  );
}

export function ExpenseForm({ farmId, currency, today, categories, crops, batches, blocks }: { farmId: string; currency: string; today: string; categories: string[]; crops: Opt[]; batches: Opt[]; blocks: Opt[] }) {
  const tr = useT();
  const [state, action] = useActionState<Result, FormData>(expenseAction.bind(null, farmId), undefined);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- new key after each completed submit
  const idem = useMemo(() => newId(), [state]);
  return (
    <form action={action} key={idem} className="space-y-4">
      <input type="hidden" name="idem" value={idem} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div><label className="label" htmlFor="e-date">{tr("Date")}</label><input id="e-date" name="spentOn" type="date" className="input" defaultValue={today} required /></div>
        <div><label className="label" htmlFor="e-amount">{tr("Amount (")}{tr(currency)})</label><input id="e-amount" name="amount" className="input" inputMode="decimal" required /></div>
        <div>
          <label className="label" htmlFor="e-cat">{tr("Category")}</label>
          <input id="e-cat" name="category" className="input" list="e-cats" required defaultValue="Fertiliser" />
          <datalist id="e-cats">{categories.map((c) => <option key={c} value={c} />)}</datalist>
        </div>
        <div><label className="label" htmlFor="e-desc">{tr("What for?")}</label><input id="e-desc" name="description" className="input" required maxLength={200} /></div>
        <div><label className="label" htmlFor="e-sup">{tr("Supplier (optional)")}</label><input id="e-sup" name="supplier" className="input" /></div>
        <div>
          <label className="label" htmlFor="e-batch">{tr("For a batch (optional)")}</label>
          <select id="e-batch" name="plantingId" className="select"><option value="">—</option>{batches.map((b) => <option key={b.id} value={b.id}>{tr(b.label)}</option>)}</select>
        </div>
        <div>
          <label className="label" htmlFor="e-crop">{tr("…or a crop (optional)")}</label>
          <select id="e-crop" name="cropId" className="select"><option value="">—</option>{crops.map((c) => <option key={c.id} value={c.id}>{tr(c.label)}</option>)}</select>
        </div>
        <div>
          <label className="label" htmlFor="e-block">{tr("Block (optional)")}</label>
          <select id="e-block" name="blockId" className="select"><option value="">—</option>{blocks.map((b) => <option key={b.id} value={b.id}>{tr(b.label)}</option>)}</select>
        </div>
      </div>
      <p className="hint">{tr("Linking a cost to a batch or crop lets Kyra show the margin per crop. Costs that aren't linked are shown separately — Kyra never spreads them over crops by guesswork.")}</p>
      <div className="flex items-center gap-3"><SubmitButton>{tr("Record cost")}</SubmitButton><Status s={state} /></div>
    </form>
  );
}

export function CustomerForm({ farmId }: { farmId: string }) {
  const tr = useT();
  const [state, action] = useActionState<Result, FormData>(customerAction.bind(null, farmId), undefined);
  return (
    <form action={action} className="space-y-3">
      <div><label className="label" htmlFor="c-name">{tr("Name")}</label><input id="c-name" name="name" className="input" required /></div>
      <div><label className="label" htmlFor="c-contact">{tr("Phone / email (optional)")}</label><input id="c-contact" name="contact" className="input" /></div>
      <div className="flex items-center gap-3"><SubmitButton>{tr("Add customer")}</SubmitButton><Status s={state} /></div>
    </form>
  );
}

export function PaymentForm({ farmId, saleId, currency }: { farmId: string; saleId: string; currency: string }) {
  const tr = useT();
  const [state, action] = useActionState<Result, FormData>(paymentAction.bind(null, farmId, saleId), undefined);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <div><label className="label" htmlFor="pay">{tr("Payment received (")}{tr(currency)})</label><input id="pay" name="amount" className="input w-40" inputMode="decimal" required /></div>
      <SubmitButton>{tr("Record payment")}</SubmitButton>
      <Status s={state} />
    </form>
  );
}

export function CancelSale({ farmId, saleId }: { farmId: string; saleId: string }) {
  const tr = useT();
  const [pending, start] = useTransition();
  return (
    <button type="button" className="btn btn-danger btn-sm" disabled={pending} onClick={() => confirm(tr("Cancel this sale? It stays in the list, marked cancelled, and no longer counts as revenue.")) && start(async () => void (await cancelSaleAction(farmId, saleId)))}>{tr("Cancel sale")}</button>
  );
}

export function DeleteExpense({ farmId, id }: { farmId: string; id: string }) {
  const tr = useT();
  const [pending, start] = useTransition();
  return (
    <button type="button" className="btn btn-ghost btn-sm" aria-label={tr("Delete cost")} disabled={pending} onClick={() => confirm(tr("Delete this cost?")) && start(async () => void (await deleteExpenseAction(farmId, id)))}><X className="h-4 w-4" /></button>
  );
}
