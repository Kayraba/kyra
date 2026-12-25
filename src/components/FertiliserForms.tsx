"use client";
import { useT } from "@/i18n/client";
import type { T } from "@/i18n/core";
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Trash2, Undo2 } from "lucide-react";
import { deleteApplicationAction, recordApplicationAction, removeFertiliserAction, restoreFertiliserAction, saveFertiliserAction, type FertResult } from "@/app/farms/[farmId]/fert-actions";
import { FERT_FORMS, FORM_LABEL, METHODS, METHOD_LABEL, fmt, inProductUnit, nutrients, perHectare, toKg, unitsFor, type AppUnit, type FertForm, type Method, type ProductUnit } from "@/domain/fertiliser";
import { toSquareMetres, type AreaUnit } from "@/domain/geo";
import { newId } from "@/domain/id";
import type { ApplicationOptions, Fertiliser } from "@/server/fertiliser";
import type { FeedDue } from "@/server/cropbook";

const Status = ({ s }: { s: FertResult }) =>
  {
  const tr = useT();
  return s?.error ? <p role="alert" className="text-sm text-red-700">{tr(s.error)}</p> : s?.ok ? <p role="status" className="text-sm text-forest-700">{tr(s.ok)}</p> : null;
};

export const stepLabel = (s: FeedDue, tr: T) => `${tr.date(s.date)} · ${tr(s.title.replace(/^Feed: /, ""))}`;
const AREA_FROM = { entered: "the area you entered", spacing: "plants × spacing", block: "the block's area" } as const;

/** Record what was applied. Works for a batch (optionally one of its scheduled feeding steps) or a whole block. */
export function ApplicationForm({ farmId, options, initial, canManageProducts }: { farmId: string; options: ApplicationOptions; initial?: { batchId?: string; stepKey?: string; blockId?: string }; canManageProducts: boolean }) {
  const tr = useT();
  const first = options.steps.find((s) => s.key === initial?.stepKey);
  const startBatch = first?.batchId ?? (options.batches.some((b) => b.id === initial?.batchId) ? initial!.batchId! : "");
  const [batchId, setBatchId] = useState(startBatch);
  const [blockId, setBlockId] = useState(!startBatch && options.blocks.some((b) => b.id === initial?.blockId) ? initial!.blockId! : "");
  const [stepKey, setStepKey] = useState(first?.key ?? "");
  const [productId, setProductId] = useState(first?.plan?.fertiliserId && options.products.some((p) => p.id === first.plan!.fertiliserId) ? first.plan.fertiliserId : (options.products[0]?.id ?? ""));
  const [amount, setAmount] = useState(first?.plan?.amount != null ? String(first.plan.amount) : "");
  const [unit, setUnit] = useState<AppUnit>(first?.plan?.unit ?? (options.products.find((p) => p.id === productId)?.unit ?? "kg"));
  const [method, setMethod] = useState<Method>("side_dress");
  const [date, setDate] = useState(options.today);
  const [area, setArea] = useState("");
  const [areaUnit, setAreaUnit] = useState<AreaUnit>("m2");
  const [notes, setNotes] = useState("");
  const [key, setKey] = useState(() => newId());
  const [result, setResult] = useState<FertResult>(undefined);
  const [pending, start] = useTransition();

  const product = options.products.find((p) => p.id === productId);
  const batch = options.batches.find((b) => b.id === batchId);
  const block = options.blocks.find((b) => b.id === (batch?.blockId ?? blockId));
  const steps = options.steps.filter((s) => s.batchId === batchId);
  const units = unitsFor(product?.unit ?? "kg");

  const chooseProduct = (id: string) => {
    setProductId(id);
    const p = options.products.find((x) => x.id === id);
    if (p && !unitsFor(p.unit).includes(unit)) setUnit(p.unit);
  };
  const chooseStep = (k: string) => {
    setStepKey(k);
    const s = options.steps.find((x) => x.key === k);
    if (!s?.plan) return;
    if (options.products.some((p) => p.id === s.plan!.fertiliserId)) setProductId(s.plan.fertiliserId);
    if (s.plan.amount !== null && s.plan.unit) {
      setAmount(String(s.plan.amount));
      setUnit(s.plan.unit);
    } else setUnit(s.plan.productUnit);
  };
  const chooseBatch = (id: string) => {
    setBatchId(id);
    setStepKey("");
  };

  // What will be stored, shown before saving. Same arithmetic as the server.
  const preview = (() => {
    const qty = Number(amount.trim().replace(",", "."));
    if (!product || !amount.trim() || !Number.isFinite(qty) || qty <= 0) return null;
    const typed = Number(area.trim().replace(",", "."));
    const covered: { m2: number; from: keyof typeof AREA_FROM } | null =
      area.trim() && Number.isFinite(typed) && typed > 0
        ? { m2: toSquareMetres(typed, areaUnit), from: "entered" }
        : batch?.areaM2 && batch.areaSource
          ? { m2: batch.areaM2, from: batch.areaSource }
          : block?.areaM2
            ? { m2: block.areaM2, from: "block" }
            : null;
    const kg = toKg(qty, unit, product.density);
    return { kg, npk: kg === null ? null : nutrients(kg, product), covered, perHa: perHectare(inProductUnit(qty, unit), covered?.m2 ?? null) };
  })();

  if (!options.products.length)
    return (
      <p className="text-sm text-muted">
        {canManageProducts ? (
          <>{tr("First add the fertilisers you use — name and the three numbers on the bag.")}{" "}<Link className="font-medium text-forest-700 underline" href={`/farms/${farmId}/fertiliser/products`}>{tr("Add a product")}</Link></>
        ) : (tr("No fertiliser products have been added yet. Ask the owner or manager to add the ones you use."))}
      </p>
    );
  if (!options.batches.length && !options.blocks.length) return <p className="text-sm text-muted">{tr("Add a block or a planting batch in the workbook first — every application belongs to one.")}</p>;

  const submit = () =>
    start(async () => {
      const r = await recordApplicationAction(farmId, { appliedOn: date, fertiliserId: productId, plantingId: batchId || undefined, blockId: batchId ? undefined : blockId || undefined, amount, unit, method, area, areaUnit, scheduleKey: stepKey || undefined, notes, idempotencyKey: key });
      setResult(r);
      if (r?.ok) {
        setAmount("");
        setNotes("");
        setArea("");
        setStepKey("");
        setKey(newId());
      }
    });

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div>
        <label className="label" htmlFor="fa-batch">{tr("Applied to")}</label>
        <select id="fa-batch" className="select" value={batchId} onChange={(e) => chooseBatch(e.target.value)}>
          <option value="">{tr("A whole block (not one batch)")}</option>
          {options.batches.map((b) => <option key={b.id} value={b.id}>{tr(b.label)}</option>)}
        </select>
      </div>
      {!batchId && (
        <div>
          <label className="label" htmlFor="fa-block">{tr("Block")}</label>
          <select id="fa-block" className="select" value={blockId} onChange={(e) => setBlockId(e.target.value)} required>
            <option value="">{tr("Choose a block…")}</option>
            {options.blocks.map((b) => <option key={b.id} value={b.id}>{tr(b.label)}</option>)}
          </select>
        </div>
      )}
      {steps.length > 0 && (
        <div>
          <label className="label" htmlFor="fa-step">{tr("Step from this batch's feeding plan")}</label>
          <select id="fa-step" className="select" value={stepKey} onChange={(e) => chooseStep(e.target.value)}>
            <option value="">{tr("Not one of the planned steps")}</option>
            {steps.map((s) => <option key={s.key} value={s.key}>{stepLabel(s, tr)}</option>)}
          </select>
          <p className="hint">{tr("Choosing the step marks it as done on the batch's schedule and ticks off its task.")}</p>
        </div>
      )}
      <div>
        <label className="label" htmlFor="fa-product">{tr("Product")}</label>
        <select id="fa-product" className="select" value={productId} onChange={(e) => chooseProduct(e.target.value)} required>
          {options.products.map((p) => <option key={p.id} value={p.id}>{tr(p.name)} ({tr(fmt(p.n))}-{tr(fmt(p.p))}-{tr(fmt(p.k))})</option>)}
        </select>
      </div>
      <div className="grid grid-cols-[1fr_6.5rem] gap-3">
        <div>
          <label className="label" htmlFor="fa-amount">{tr("Amount applied (in total)")}</label>
          <input id="fa-amount" className="input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required placeholder={tr("e.g. 3")} />
        </div>
        <div>
          <label className="label" htmlFor="fa-unit">{tr("Unit")}</label>
          <select id="fa-unit" className="select" value={unit} onChange={(e) => setUnit(e.target.value as AppUnit)}>
            {units.map((u) => <option key={u} value={u}>{tr(u)}</option>)}
          </select>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="fa-date">{tr("Date")}</label>
          <input id="fa-date" type="date" className="input" value={date} max={options.today} onChange={(e) => setDate(e.target.value)} required />
        </div>
        <div>
          <label className="label" htmlFor="fa-method">{tr("How")}</label>
          <select id="fa-method" className="select" value={method} onChange={(e) => setMethod(e.target.value as Method)}>
            {METHODS.map((m) => <option key={m} value={m}>{tr(METHOD_LABEL[m])}</option>)}
          </select>
        </div>
      </div>
      <details className="rounded-xl bg-paper px-3 py-2 text-sm">
        <summary className="cursor-pointer font-medium">{tr("Only part of the")}{" "}{batchId ? tr("batch") : tr("block")}{tr("? Enter the area covered")}</summary>
        <div className="mt-3 grid grid-cols-[1fr_6.5rem] gap-3">
          <div>
            <label className="label" htmlFor="fa-area">{tr("Area covered")}</label>
            <input id="fa-area" className="input" inputMode="decimal" value={area} onChange={(e) => setArea(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="fa-area-unit">{tr("Area unit")}</label>
            <select id="fa-area-unit" className="select" value={areaUnit} onChange={(e) => setAreaUnit(e.target.value as AreaUnit)}>
              <option value="m2">m²</option><option value="ha">{tr("ha")}</option><option value="acre">{tr("acre")}</option>
            </select>
          </div>
        </div>
        <p className="hint">{tr("Leave empty to use")}{" "}{batch?.areaM2 ? tr("the batch's {0} m² ({1})", [fmt(batch.areaM2, 1), AREA_FROM[batch.areaSource ?? "block"]]) : block?.areaM2 ? tr("the block's {0} m²", [fmt(block.areaM2, 1)]) : tr("no area — add an area to the block to see rates per hectare")}.</p>
      </details>
      <div>
        <label className="label" htmlFor="fa-notes">{tr("Notes (optional)")}</label>
        <input id="fa-notes" className="input" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} placeholder={tr("e.g. after rain, ring around each plant")} />
      </div>
      {preview && (
        <div className="rounded-xl border border-forest-100 bg-forest-50 px-4 py-3 text-sm text-forest-900" aria-live="polite">
          {preview.npk ? (
            <p>{tr("This adds")}{" "}<strong>N {tr(fmt(preview.npk.n))}{" "}{tr("kg")}</strong> · <strong>P₂O₅ {tr(fmt(preview.npk.p))}{" "}{tr("kg")}</strong> · <strong>K₂O {tr(fmt(preview.npk.k))}{" "}{tr("kg")}</strong>{preview.kg !== null && unit !== "kg" ? tr(" ({0} kg of product)", [fmt(preview.kg)]) : ""}.</p>
          ) : (
            <p>{tr("Nutrients can't be worked out for this liquid until its density (kg per litre) is added to the product.")}</p>
          )}
          {preview.covered && preview.perHa !== null ? (
            <p className="mt-1 text-forest-800">{tr(fmt(preview.perHa, 1))} {tr(product?.unit)}{" "}{tr("per hectare over")}{" "}{tr(fmt(preview.covered.m2, 1))} m² ({tr(AREA_FROM[preview.covered.from])}).</p>
          ) : (
            <p className="mt-1 text-forest-800">{tr("No area known, so no rate per hectare.")}</p>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="btn btn-primary" disabled={pending} aria-busy={pending}>{pending ? tr("Saving…") : tr("Record application")}</button>
        <Status s={result} />
      </div>
    </form>
  );
}

export function DeleteApplicationButton({ farmId, id, label }: { farmId: string; id: string; label: string }) {
  const tr = useT();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        className="btn btn-ghost btn-sm text-red-700"
        disabled={pending}
        aria-label={tr("Remove {0}", [label])}
        title={tr("Remove this entry")}
        onClick={() => {
          if (!window.confirm(tr("Remove this entry?\n\n{0}", [label]))) return;
          start(async () => setError((await deleteApplicationAction(farmId, id))?.error ?? null));
        }}
      >
        <Trash2 className="h-4 w-4" aria-hidden="true" />
      </button>
      {error && <span role="alert" className="block text-xs text-red-700">{tr(error)}</span>}
    </>
  );
}

type ProductValues = { name: string; form: FertForm; unit: ProductUnit; n: string; p: string; k: string; other: string; density: string; notes: string };
const blank: ProductValues = { name: "", form: "granular", unit: "kg", n: "", p: "", k: "", other: "", density: "", notes: "" };

/** Add or edit one of the farm's own fertiliser products. */
export function ProductForm({ farmId, product }: { farmId: string; product?: Fertiliser }) {
  const tr = useT();
  const router = useRouter();
  const [v, setV] = useState<ProductValues>(
    product
      ? { name: product.name, form: product.form, unit: product.unit, n: fmt(product.n_pct), p: fmt(product.p_pct), k: fmt(product.k_pct), other: product.other_nutrients ?? "", density: product.density_kg_l ? fmt(product.density_kg_l) : "", notes: product.notes ?? "" }
      : blank,
  );
  const [result, setResult] = useState<FertResult>(undefined);
  const [pending, start] = useTransition();
  const set = <K extends keyof ProductValues>(k: K, val: ProductValues[K]) => {
    setV((x) => ({ ...x, [k]: val }));
    setResult(undefined);
  };
  const analysisChanged = !!product && product.uses > 0 && (Number(v.n.replace(",", ".") || 0) !== product.n_pct || Number(v.p.replace(",", ".") || 0) !== product.p_pct || Number(v.k.replace(",", ".") || 0) !== product.k_pct);
  const submit = () =>
    start(async () => {
      const r = await saveFertiliserAction(farmId, { id: product?.id, revision: product?.revision, name: v.name, form: v.form, unit: v.unit, n: v.n, p: v.p, k: v.k, otherNutrients: v.other, density: v.density, notes: v.notes });
      setResult(r);
      if (r?.ok) {
        if (product) router.push(`/farms/${farmId}/fertiliser/products`);
        else setV(blank);
      }
    });
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div>
        <label className="label" htmlFor="fp-name">{tr("Name")}</label>
        <input id="fp-name" className="input" value={v.name} onChange={(e) => set("name", e.target.value)} required maxLength={120} placeholder={tr("As on the bag, e.g. NPK 15-15-15")} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="fp-form">{tr("Kind")}</label>
          <select
            id="fp-form"
            className="select"
            value={v.form}
            onChange={(e) => {
              const f = e.target.value as FertForm;
              setV((x) => ({ ...x, form: f, unit: product ? x.unit : f === "liquid" || f === "foliar" ? "L" : "kg" }));
            }}
          >
            {FERT_FORMS.map((f) => <option key={f} value={f}>{tr(FORM_LABEL[f])}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="fp-unit">{tr("Measured by")}</label>
          <select id="fp-unit" className="select" value={v.unit} onChange={(e) => set("unit", e.target.value as ProductUnit)}>
            <option value="kg">{tr("Weight (kg, g, t)")}</option>
            <option value="L">{tr("Volume (L, mL)")}</option>
          </select>
        </div>
      </div>
      <fieldset>
        <legend className="label">{tr("Analysis on the label (% by weight)")}</legend>
        <div className="grid grid-cols-3 gap-3">
          {([["n", "N"], ["p", "P₂O₅"], ["k", "K₂O"]] as const).map(([f, l]) => (
            <div key={f}>
              <label className="text-xs font-semibold text-muted" htmlFor={`fp-${f}`}>{tr(l)} %</label>
              <input id={`fp-${f}`} className="input" inputMode="decimal" value={v[f]} onChange={(e) => set(f, e.target.value)} placeholder="0" />
            </div>
          ))}
        </div>
        <p className="hint">{tr("The three numbers on the bag, in that order — 15-15-15 means 15, 15 and 15. Leave empty when the label doesn't give them (0 is assumed).")}</p>
      </fieldset>
      {v.unit === "L" && (
        <div>
          <label className="label" htmlFor="fp-density">{tr("Density (kg per litre)")}</label>
          <input id="fp-density" className="input" inputMode="decimal" value={v.density} onChange={(e) => set("density", e.target.value)} placeholder={tr("e.g. 1.2 — on the label or data sheet")} />
          <p className="hint">{tr("Needed to turn litres into nutrients. Without it, Kyra still records litres but leaves this product out of the nutrient totals.")}</p>
        </div>
      )}
      <div>
        <label className="label" htmlFor="fp-other">{tr("Other nutrients (optional)")}</label>
        <input id="fp-other" className="input" value={v.other} onChange={(e) => set("other", e.target.value)} maxLength={200} placeholder={tr("e.g. 2% MgO, 18% S, trace elements")} />
      </div>
      <div>
        <label className="label" htmlFor="fp-notes">{tr("Notes (optional)")}</label>
        <textarea id="fp-notes" className="textarea" rows={2} value={v.notes} onChange={(e) => set("notes", e.target.value)} maxLength={2000} placeholder={tr("Supplier, bag size, safety notes from the label…")} />
      </div>
      {analysisChanged && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">{tr("This changes the nutrient totals of {0} recorded application{1}", [product!.uses, product!.uses === 1 ? "" : "s"])}{tr(". If you only fixed a typing mistake, save. If the product itself changed, add it as a new product instead.")}</p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="btn btn-primary" disabled={pending} aria-busy={pending}>{pending ? tr("Saving…") : product ? tr("Save product") : tr("Add product")}</button>
        {product && <Link href={`/farms/${farmId}/fertiliser/products`} className="btn btn-ghost">{tr("Cancel")}</Link>}
        <Status s={result} />
      </div>
    </form>
  );
}

export function RemoveProductButton({ farmId, id, name, used }: { farmId: string; id: string; name: string; used: boolean }) {
  const tr = useT();
  const [pending, start] = useTransition();
  const [result, setResult] = useState<FertResult>(undefined);
  return (
    <span className="inline-flex flex-col items-end">
      <button
        type="button"
        className="btn btn-ghost btn-sm text-red-700"
        disabled={pending}
        onClick={() => {
          if (!window.confirm(used ? tr("Remove {0} from your list?\n\nPast applications keep it, and you can bring it back later.", [name]) : tr("Delete {0}?", [name]))) return;
          start(async () => setResult(await removeFertiliserAction(farmId, id)));
        }}
      >
        <Trash2 className="h-4 w-4" aria-hidden="true" />{" "}{tr("Remove")}<span className="sr-only"> {tr(name)}</span>
      </button>
      {result?.error && <span role="alert" className="mt-1 max-w-[16rem] text-right text-xs text-red-700">{tr(result.error)}</span>}
    </span>
  );
}

export function RestoreProductButton({ farmId, id, name }: { farmId: string; id: string; name: string }) {
  const tr = useT();
  const [pending, start] = useTransition();
  const [result, setResult] = useState<FertResult>(undefined);
  return (
    <span className="inline-flex flex-col items-end">
      <button type="button" className="btn btn-secondary btn-sm" disabled={pending} onClick={() => start(async () => setResult(await restoreFertiliserAction(farmId, id)))}>
        <Undo2 className="h-4 w-4" aria-hidden="true" />{" "}{tr("Bring back")}<span className="sr-only"> {tr(name)}</span>
      </button>
      {result?.error && <span role="alert" className="mt-1 text-xs text-red-700">{tr(result.error)}</span>}
    </span>
  );
}
