"use client";
import { useT } from "@/i18n/client";
import { Check, Leaf } from "lucide-react";
// Field mode: works with no signal. Reads come from a saved snapshot; changes go into a
// queue on the phone and are sent when there is a connection. Each change has a unique key,
// so sending it twice never creates a duplicate on the server.
import { useCallback, useEffect, useMemo, useState } from "react";
import { newId } from "@/domain/id";
import { METHODS, METHOD_LABEL, unitsFor, type AppUnit, type Method } from "@/domain/fertiliser";

interface Snapshot {
  version: number;
  generatedAt: string;
  farm: { id: string; name: string; timezone: string };
  role: string;
  today: string;
  can: { completeTasks: boolean; harvest: boolean; log: boolean; apply?: boolean };
  tasks: { id: string; title: string; details: string | null; due_on: string | null; assignee_name: string | null; batch_code: string | null; block_name: string | null; mine: boolean; anyone: boolean; source_key?: string | null; revision?: number; schedule_state?: string | null }[];
  batches: { id: string; code: string; label: string; block: string | null; day: number | null; stage: { name: string; do: string | null; check: string | null; ask: string | null; confirmed?: boolean } | null; guide?: { version: number; scope: string; reviewed: boolean } | null; watering: string | null }[];
  blocks: { id: string; label: string }[];
  // Added in snapshot version 2; a copy saved by an older Kyra doesn't have them.
  products?: { id: string; name: string; unit: "kg" | "L" }[];
  feeding?: FeedStep[];
}
interface FeedStep { key: string; batchId: string; batchCode: string; date: string; title: string; details: string | null; apply: string | null; fertiliserId: string | null; amount: number | null; unit: AppUnit | null }
type Mutation =
  | { key: string; type: "harvest"; data: { plantingId: string; harvestedOn: string; quantity: string; unit: string; notes?: string }; label: string; createdAt: string; error?: string }
  | { key: string; type: "log"; data: { loggedOn: string; kind: string; note: string; plantingId?: string; needsOwner?: boolean }; label: string; createdAt: string; error?: string }
  | { key: string; type: "task_done"; data: { taskId: string; note?: string; seen?: number }; label: string; createdAt: string; error?: string }
  | { key: string; type: "application"; data: { appliedOn: string; fertiliserId: string; plantingId?: string; blockId?: string; amount: string; unit: string; method: string; scheduleKey?: string; notes?: string }; label: string; createdAt: string; error?: string };

const store = {
  get<T>(k: string): T | null {
    try {
      const v = localStorage.getItem(k);
      return v ? (JSON.parse(v) as T) : null;
    } catch {
      return null;
    }
  },
  set(k: string, v: unknown) {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {}
  },
};

function localToday(tz: string) {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export function FieldApp({ farmId, userId }: { farmId: string; userId: string }) {
  const tr = useT();
  const snapKey = `kyra:field:${userId}:${farmId}`;
  const queueKey = `kyra:queue:${userId}:${farmId}`;
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [queue, setQueue] = useState<Mutation[]>([]);
  const [online, setOnline] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  const [tab, setTab] = useState<"work" | "batches" | "record">("work");
  const [feedStep, setFeedStep] = useState<string>(""); // feeding step chosen on "Today's work", carried to the form

  const saveQueue = useCallback(
    (q: Mutation[]) => {
      setQueue(q);
      store.set(queueKey, q);
    },
    [queueKey],
  );

  const refresh = useCallback(async () => {
    try {
      const r = await fetch(`/farms/${farmId}/field/snapshot`, { cache: "no-store", credentials: "same-origin" });
      if (r.status === 401) return setSignedOut(true);
      if (!r.ok) return;
      const s = (await r.json()) as Snapshot;
      store.set(snapKey, s);
      setSnap(s);
    } catch {
      /* offline: keep the saved snapshot */
    }
  }, [farmId, snapKey]);

  const sync = useCallback(async () => {
    const q = store.get<Mutation[]>(queueKey) ?? [];
    const pending = q.filter((m) => !m.error);
    if (!pending.length) return refresh();
    setSyncing(true);
    try {
      const r = await fetch(`/farms/${farmId}/field/sync`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mutations: pending.map(({ key, type, data }) => ({ key, type, data })) }),
      });
      if (r.status === 401) {
        setSignedOut(true);
        return;
      }
      if (!r.ok) throw new Error();
      const { results } = (await r.json()) as { results: { key: string; status: string; message?: string }[] };
      const byKey = new Map(results.map((x) => [x.key, x]));
      const latest = store.get<Mutation[]>(queueKey) ?? [];
      const remaining = latest
        .map((m) => {
          const res = byKey.get(m.key);
          if (!res) return m;
          if (res.status === "applied" || res.status === "duplicate") return null;
          return { ...m, error: res.message ?? "Not accepted" };
        })
        .filter(Boolean) as Mutation[];
      saveQueue(remaining);
      const sent = results.filter((x) => x.status !== "rejected").length;
      setNote(sent ? `Sent ${sent} change${sent === 1 ? "" : "s"} to the farm records.` : null);
      await refresh();
    } catch {
      setNote("Couldn't reach Kyra. Your changes are kept on this phone and will be sent later.");
    } finally {
      setSyncing(false);
    }
  }, [farmId, queueKey, refresh, saveQueue]);

  useEffect(() => {
    // Load what this phone already has, then try to update.
    const s = store.get<Snapshot>(snapKey);
    const q = store.get<Mutation[]>(queueKey) ?? [];
    queueMicrotask(() => {
      if (s) setSnap(s);
      setQueue(q);
      setOnline(navigator.onLine);
    });
    const first = setTimeout(() => void sync(), 0);
    const on = () => {
      setOnline(true);
      void sync();
    };
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    // Make this page work offline next time (needs HTTPS or localhost).
    if ("serviceWorker" in navigator && window.isSecureContext) {
      navigator.serviceWorker
        .register("/sw.js")
        .then(() => navigator.serviceWorker.ready)
        .then((reg) => {
          const urls = [location.pathname, ...performance.getEntriesByType("resource").map((e) => e.name)];
          reg.active?.postMessage({ type: "cache-urls", urls });
        })
        .catch(() => {});
    }
    return () => {
      clearTimeout(first);
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, [snapKey, queueKey, sync]);

  const enqueue = (m: Omit<Mutation, "key" | "createdAt">) => {
    const full = { ...m, key: newId(), createdAt: new Date().toISOString() } as Mutation;
    saveQueue([...(store.get<Mutation[]>(queueKey) ?? []), full]);
    setNote(online ? "Saved. Sending…" : "Saved on this phone. It will be sent when you have signal.");
    if (navigator.onLine) void sync();
  };

  const doneTaskIds = useMemo(() => new Set(queue.filter((m) => m.type === "task_done").map((m) => (m.data as { taskId: string }).taskId)), [queue]);
  const appliedKeys = useMemo(() => new Set(queue.flatMap((m) => (m.type === "application" && m.data.scheduleKey ? [m.data.scheduleKey] : []))), [queue]);
  const today = snap ? localToday(snap.farm.timezone) : "";

  if (signedOut)
    return (
      <div className="card p-6 text-center">
        <p className="font-semibold">{tr("Please sign in again.")}</p>
        <p className="mt-1 text-sm text-muted">{queue.length ? tr("{0} change(s) are kept on this phone and will be sent after you sign in.", [queue.length]) : ""}</p>
        <a className="btn btn-primary mt-4" href={`/signin?next=/farms/${farmId}/field`}>{tr("Sign in")}</a>
      </div>
    );
  if (!snap) return <div className="card p-6 text-center text-sm text-muted">{online ? tr("Loading the farm…") : tr("You're offline and this phone has no saved copy yet. Open Field mode once with signal.")}</div>;

  const canApply = !!snap.can.apply && (snap.products?.length ?? 0) > 0;
  const feeding = (snap.feeding ?? []).filter((f) => !appliedKeys.has(f.key));
  // A feeding step that is also a task is shown once, as the task, with a button to record it.
  const openTasks = snap.tasks.filter((t) => !doneTaskIds.has(t.id) && !(t.source_key && appliedKeys.has(t.source_key)));
  const taskKeys = new Set(openTasks.map((t) => t.source_key));
  const looseFeeding = feeding.filter((f) => !taskKeys.has(f.key));
  const waiting = queue.filter((m) => !m.error).length;
  const failed = queue.filter((m) => m.error);
  return (
    <div className="mx-auto max-w-xl">
      <div className={`sticky top-16 z-20 mb-4 flex items-center justify-between gap-2 rounded-2xl px-4 py-3 text-sm shadow-sm ${online ? "bg-forest-700 text-white" : "bg-amber-500 text-amber-950"}`} role="status" aria-live="polite">
        <span>
          <strong>{online ? tr("Online") : tr("Offline")}</strong> · {waiting ? tr("{0} waiting to send", [waiting]) : tr("everything sent")}
          <span className="block text-xs opacity-80">{tr("Farm copy from")}{" "}{new Date(snap.generatedAt).toLocaleString(tr.intl, { timeZone: snap.farm.timezone, dateStyle: "short", timeStyle: "short" })}</span>
        </span>
        <button type="button" className="btn btn-sm bg-white/90 text-forest-900" onClick={() => void sync()} disabled={syncing}>{syncing ? tr("Sending…") : tr("Sync now")}</button>
      </div>
      {note && <p className="mb-3 rounded-xl bg-white px-4 py-2 text-sm">{tr(note)}</p>}
      {failed.length > 0 && (
        <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          <p className="font-semibold">{tr("Not accepted by the farm records:")}</p>
          <ul className="mt-1 space-y-1">
            {failed.map((m) => (
              <li key={m.key} className="flex items-start justify-between gap-2">
                <span>{tr(m.label)} — {tr(m.error)}</span>
                <button type="button" className="text-xs underline" onClick={() => saveQueue(queue.filter((x) => x.key !== m.key))}>{tr("Discard")}</button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <nav className="mb-4 grid grid-cols-3 gap-2" aria-label={tr("Field mode sections")}>
        {([["work", "Today's work"], ["batches", "Batches"], ["record", "Record"]] as const).map(([k, l]) => (
          <button key={k} type="button" className={`btn ${tab === k ? "btn-primary" : "btn-secondary"}`} aria-pressed={tab === k} onClick={() => setTab(k)}>{tr(l)}</button>
        ))}
      </nav>

      {tab === "work" && (
        <ul className="space-y-3">
          {openTasks.length === 0 && <li className="card p-5 text-sm text-muted">{tr("No open tasks for the next 7 days.")}</li>}
          {openTasks.map((t) => {
            const mayTick = snap.can.completeTasks && (t.mine || t.anyone || snap.role !== "worker");
            const step = canApply ? feeding.find((f) => f.key === t.source_key) : undefined;
            return (
              <li key={t.id} className="card p-4">
                <p className="text-base font-semibold">{tr(t.title)}</p>
                <p className="mt-1 text-xs text-muted">
                  {t.due_on ? (t.due_on < today ? tr("Overdue ({0})", [t.due_on]) : t.due_on === today ? tr("Today") : tr("Due {0}", [t.due_on])) : tr("No date")}
                  {t.mine ? tr(" · for you") : t.anyone ? tr(" · anyone") : t.assignee_name ? ` · ${t.assignee_name}` : ""}
                  {t.batch_code ? tr(" · batch {0}", [t.batch_code]) : ""}{t.block_name ? ` · ${t.block_name}` : ""}
                </p>
                {t.schedule_state === "obsolete" && <p className="mt-2 rounded-lg bg-amber-50 px-2 py-1 text-xs font-medium text-amber-900">{tr("The plan changed: this step may no longer be needed. Ask before doing it.")}</p>}
                {t.details && <p className="mt-2 whitespace-pre-line text-sm">{tr(t.details)}</p>}
                {step && (
                  <button
                    type="button"
                    className="btn btn-primary btn-lg mt-3 w-full"
                    onClick={() => {
                      setFeedStep(step.key);
                      setTab("record");
                    }}
                  >
                    <Leaf className="h-5 w-5" aria-hidden="true" />{" "}{tr("Record what was applied")}</button>
                )}
                {mayTick && (
                  <button type="button" className={`btn btn-lg w-full ${step ? "btn-secondary mt-2" : "btn-primary mt-3"}`} onClick={() => enqueue({ type: "task_done", data: { taskId: t.id, seen: t.revision }, label: tr("Done: {0}", [t.title]) })}>
                    <Check className="h-5 w-5" aria-hidden="true" /> {step ? tr("Mark done without recording") : tr("Mark done")}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {tab === "work" && looseFeeding.length > 0 && (
        <section className="mt-6" aria-labelledby="field-feeding">
          <h2 id="field-feeding" className="mb-2 font-display text-lg font-semibold">{tr("Feeding due")}</h2>
          <ul className="space-y-3">
            {looseFeeding.map((f) => (
              <li key={f.key} className="card p-4">
                <p className="flex items-start gap-2 text-base font-semibold"><Leaf className="mt-1 h-4 w-4 flex-none text-clay" aria-hidden="true" /> {tr(f.batchCode)}: {tr(f.title)}</p>
                <p className="mt-1 text-xs text-muted">{f.date < today ? tr("Was due {0}", [f.date]) : f.date === today ? tr("Today") : tr("Due {0}", [f.date])}</p>
                {f.apply && <p className="mt-2 text-sm"><strong>{tr("Apply:")}</strong> {tr(f.apply)}</p>}
                {f.details && <p className="mt-1 whitespace-pre-line text-sm text-muted">{tr(f.details)}</p>}
                {canApply && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-lg mt-3 w-full"
                    onClick={() => {
                      setFeedStep(f.key);
                      setTab("record");
                    }}
                  >{tr("Record what was applied")}</button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {tab === "batches" && (
        <ul className="space-y-3">
          {snap.batches.length === 0 && <li className="card p-5 text-sm text-muted">{tr("No active batches.")}</li>}
          {snap.batches.map((b) => (
            <li key={b.id} className="card p-4">
              <p className="font-semibold">{b.code} · {tr(b.label)}</p>
              <p className="text-xs text-muted">{b.block ?? tr("No block")}{b.day !== null && b.day >= 0 ? tr(" · day {0}", [b.day]) : ""}</p>
              {b.stage ? (
                <div className="mt-2 space-y-1 rounded-xl bg-paper p-3 text-sm">
                  <p className="font-semibold text-forest-800">{tr("Stage:")}{" "}{tr(b.stage.name)} <span className="font-normal text-muted">· {b.stage.confirmed ? tr("confirmed in the field") : tr("by the calendar")}</span></p>
                  {b.stage.do && <p className="whitespace-pre-line"><strong>{tr("Do:")}</strong> {tr(b.stage.do)}</p>}
                  {b.stage.check && <p className="whitespace-pre-line"><strong>{tr("Check:")}</strong> {tr(b.stage.check)}</p>}
                  {b.stage.ask && <p className="whitespace-pre-line text-clay"><strong>{tr("Ask the owner if:")}</strong> {tr(b.stage.ask)}</p>}
                  {b.guide && <p className="text-xs text-muted">{b.guide.reviewed ? tr("Guide version {0}", [b.guide.version]) : tr("From the crop library — not reviewed by the owner yet")}</p>}
                </div>
              ) : <p className="mt-2 text-xs text-muted">{tr("No stage guide yet.")}</p>}
              {b.watering && <p className="mt-2 text-sm"><strong>{tr("Watering:")}</strong> {tr(b.watering)}</p>}
            </li>
          ))}
        </ul>
      )}

      {tab === "record" && <RecordForms snap={snap} today={today} enqueue={enqueue} feeding={feeding} feedStep={feedStep} onApplied={() => setFeedStep("")} />}
      <p className="mt-6 text-xs text-muted">{tr("This phone keeps a copy of this farm's plan for offline use. Signing out removes it.")}</p>
    </div>
  );
}

function ApplicationFieldForm({ snap, today, enqueue, feeding, feedStep, onApplied }: { snap: Snapshot; today: string; enqueue: (m: Omit<Mutation, "key" | "createdAt">) => void; feeding: FeedStep[]; feedStep: string; onApplied: () => void }) {
  const tr = useT();
  const products = snap.products ?? [];
  const first = feeding.find((f) => f.key === feedStep);
  const [target, setTarget] = useState(first ? `p:${first.batchId}` : snap.batches[0] ? `p:${snap.batches[0].id}` : snap.blocks[0] ? `b:${snap.blocks[0].id}` : "");
  const [step, setStep] = useState(first?.key ?? "");
  const [productId, setProductId] = useState(first?.fertiliserId && products.some((p) => p.id === first.fertiliserId) ? first.fertiliserId : (products[0]?.id ?? ""));
  const [amount, setAmount] = useState(first?.amount != null ? String(first.amount) : "");
  const [unit, setUnit] = useState<AppUnit>(first?.unit ?? products.find((p) => p.id === productId)?.unit ?? "kg");
  const [method, setMethod] = useState<Method>("side_dress");
  const product = products.find((p) => p.id === productId);
  const steps = feeding.filter((f) => target === `p:${f.batchId}`);
  const pickStep = (k: string) => {
    setStep(k);
    const f = feeding.find((x) => x.key === k);
    if (!f) return;
    if (f.fertiliserId && products.some((p) => p.id === f.fertiliserId)) {
      setProductId(f.fertiliserId);
      setUnit(f.unit ?? products.find((p) => p.id === f.fertiliserId)!.unit);
    }
    if (f.amount != null) setAmount(String(f.amount));
  };
  const pickProduct = (id: string) => {
    setProductId(id);
    const p = products.find((x) => x.id === id);
    if (p && !unitsFor(p.unit).includes(unit)) setUnit(p.unit);
  };
  const where = target.startsWith("p:") ? (snap.batches.find((b) => b.id === target.slice(2))?.code ?? "") : (snap.blocks.find((b) => b.id === target.slice(2))?.label ?? "");
  return (
    <form
      className="card space-y-3 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!target || !product || !amount.trim()) return;
        enqueue({
          type: "application",
          data: { appliedOn: today, fertiliserId: product.id, plantingId: target.startsWith("p:") ? target.slice(2) : undefined, blockId: target.startsWith("b:") ? target.slice(2) : undefined, amount, unit, method, scheduleKey: step || undefined },
          label: tr("Fertiliser {0} {1} {2} on {3}", [amount, unit, product.name, where]),
        });
        setAmount("");
        setStep("");
        onApplied();
      }}
    >
      <h2 className="font-display text-lg font-semibold">{tr("Fertiliser applied")}</h2>
      <div>
        <label className="label" htmlFor="fa-target">{tr("Applied to")}</label>
        <select id="fa-target" className="select" value={target} onChange={(e) => { setTarget(e.target.value); setStep(""); }}>
          {snap.batches.length > 0 && <optgroup label={tr("Batches")}>{snap.batches.map((b) => <option key={b.id} value={`p:${b.id}`}>{b.code} · {tr(b.label)}</option>)}</optgroup>}
          {snap.blocks.length > 0 && <optgroup label={tr("Whole blocks")}>{snap.blocks.map((b) => <option key={b.id} value={`b:${b.id}`}>{tr(b.label)}</option>)}</optgroup>}
        </select>
      </div>
      {steps.length > 0 && (
        <div>
          <label className="label" htmlFor="fa-step">{tr("Planned step")}</label>
          <select id="fa-step" className="select" value={step} onChange={(e) => pickStep(e.target.value)}>
            <option value="">{tr("Not one of the planned steps")}</option>
            {steps.map((f) => <option key={f.key} value={f.key}>{tr(f.date)} · {tr(f.title)}</option>)}
          </select>
        </div>
      )}
      <div>
        <label className="label" htmlFor="fa-product">{tr("Product")}</label>
        <select id="fa-product" className="select" value={productId} onChange={(e) => pickProduct(e.target.value)}>{products.map((p) => <option key={p.id} value={p.id}>{tr(p.name)}</option>)}</select>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div><label className="label" htmlFor="fa-amount">{tr("Amount (total)")}</label><input id="fa-amount" className="input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required /></div>
        <div><label className="label" htmlFor="fa-unit">{tr("Unit")}</label><select id="fa-unit" className="select" value={unit} onChange={(e) => setUnit(e.target.value as AppUnit)}>{unitsFor(product?.unit ?? "kg").map((u) => <option key={u} value={u}>{tr(u)}</option>)}</select></div>
      </div>
      <div>
        <label className="label" htmlFor="fa-method">{tr("How")}</label>
        <select id="fa-method" className="select" value={method} onChange={(e) => setMethod(e.target.value as Method)}>{METHODS.map((m) => <option key={m} value={m}>{tr(METHOD_LABEL[m])}</option>)}</select>
      </div>
      <button className="btn btn-primary btn-lg w-full" type="submit" disabled={!target}>{tr("Save application")}</button>
    </form>
  );
}

function RecordForms({ snap, today, enqueue, feeding, feedStep, onApplied }: { snap: Snapshot; today: string; enqueue: (m: Omit<Mutation, "key" | "createdAt">) => void; feeding: FeedStep[]; feedStep: string; onApplied: () => void }) {
  const tr = useT();
  const [batch, setBatch] = useState(snap.batches[0]?.id ?? "");
  const [qty, setQty] = useState("");
  const [unit, setUnit] = useState("kg");
  const [kind, setKind] = useState("observation");
  const [text, setText] = useState("");
  const [logBatch, setLogBatch] = useState("");
  const label = (id: string) => snap.batches.find((b) => b.id === id)?.code ?? "";
  const application =
    snap.can.apply &&
        ((snap.products?.length ?? 0) > 0 ? (
          <ApplicationFieldForm key={feedStep} snap={snap} today={today} enqueue={enqueue} feeding={feeding} feedStep={feedStep} onApplied={onApplied} />
        ) : (
          <div className="card p-4 text-sm text-muted"><h2 className="font-display text-lg font-semibold text-ink">{tr("Fertiliser applied")}</h2><p className="mt-1">{tr("No fertiliser products have been added for this farm yet. The owner or manager adds them under Fertiliser → Products.")}</p></div>
        ));
  return (
    <div className="space-y-4">
      {feedStep && application}
      {snap.can.harvest && (
        <form
          className="card space-y-3 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!batch || !qty.trim()) return;
            enqueue({ type: "harvest", data: { plantingId: batch, harvestedOn: today, quantity: qty, unit }, label: tr("Harvest {0} {1} from {2}", [qty, unit, label(batch)]) });
            setQty("");
          }}
        >
          <h2 className="font-display text-lg font-semibold">{tr("Harvest")}</h2>
          <div><label className="label" htmlFor="f-batch">{tr("Batch")}</label><select id="f-batch" className="select" value={batch} onChange={(e) => setBatch(e.target.value)}>{snap.batches.map((b) => <option key={b.id} value={b.id}>{b.code} · {tr(b.label)}</option>)}</select></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label" htmlFor="f-qty">{tr("Quantity")}</label><input id="f-qty" className="input" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} required /></div>
            <div><label className="label" htmlFor="f-unit">{tr("Unit")}</label><input id="f-unit" className="input" value={unit} onChange={(e) => setUnit(e.target.value)} required /></div>
          </div>
          <button className="btn btn-primary btn-lg w-full" type="submit" disabled={!snap.batches.length}>{tr("Save harvest")}</button>
        </form>
      )}
      {!feedStep && application}
      {snap.can.log && (
        <form
          className="card space-y-3 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!text.trim()) return;
            enqueue({ type: "log", data: { loggedOn: today, kind, note: text.trim(), plantingId: logBatch || undefined, needsOwner: kind === "question" || kind === "problem" }, label: tr("Note: {0}", [text.trim().slice(0, 40)]) });
            setText("");
          }}
        >
          <h2 className="font-display text-lg font-semibold">{tr("Note or question")}</h2>
          <div><label className="label" htmlFor="f-kind">{tr("Type")}</label>
            <select id="f-kind" className="select" value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="observation">{tr("Something I saw")}</option><option value="watering">{tr("Watering done")}</option><option value="feeding">{tr("Feeding done")}</option>
              <option value="problem">{tr("Problem (owner will see it)")}</option><option value="question">{tr("Question for the owner")}</option>
            </select>
          </div>
          <div><label className="label" htmlFor="f-lbatch">{tr("Batch (optional)")}</label><select id="f-lbatch" className="select" value={logBatch} onChange={(e) => setLogBatch(e.target.value)}><option value="">—</option>{snap.batches.map((b) => <option key={b.id} value={b.id}>{b.code} · {tr(b.label)}</option>)}</select></div>
          <div><label className="label" htmlFor="f-text">{tr("What happened?")}</label><textarea id="f-text" className="textarea" rows={3} value={text} onChange={(e) => setText(e.target.value)} required /></div>
          <button className="btn btn-primary btn-lg w-full" type="submit">{tr("Save note")}</button>
        </form>
      )}
    </div>
  );
}
