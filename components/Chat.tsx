"use client";
import { useT } from "@/i18n/client";
import { useRef, useState, useTransition } from "react";
import { askAction } from "@/app/farms/[farmId]/assistant/actions";

type Msg = { role: "user" | "assistant"; text: string };
const EXAMPLES = ["Which batches are due to harvest in the next two weeks?", "What should workers check this week?", "How much have we harvested of each crop?", "Which crops don't have a stage guide yet?"];

export function Chat({ farmId }: { farmId: string }) {
  const tr = useT();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const endRef = useRef<HTMLDivElement>(null);
  const send = (text: string) => {
    if (!text.trim() || pending) return;
    const next = [...msgs, { role: "user" as const, text: text.trim() }];
    setMsgs(next);
    setInput("");
    setError(null);
    start(async () => {
      const r = await askAction(farmId, next);
      if (r.answer) setMsgs((m) => [...m, { role: "assistant", text: r.answer! }]);
      else setError(r.error ?? "Something went wrong.");
      setTimeout(() => endRef.current?.scrollIntoView({ behavior: "smooth" }), 50);
    });
  };
  return (
    <div className="card flex min-h-[480px] flex-col">
      <div className="flex-1 space-y-4 overflow-y-auto p-5" aria-live="polite">
        {msgs.length === 0 && (
          <div>
            <p className="mb-3 text-sm text-muted">{tr("Try one of these:")}</p>
            <div className="flex flex-wrap gap-2">
              {EXAMPLES.map((e) => <button key={e} type="button" className="btn btn-secondary btn-sm whitespace-normal text-left" onClick={() => send(e)}>{tr(e)}</button>)}
            </div>
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={m.role === "user" ? "ml-auto max-w-[85%] rounded-2xl rounded-br-sm bg-forest-700 px-4 py-2.5 text-white" : "max-w-[90%] whitespace-pre-wrap rounded-2xl rounded-bl-sm bg-paper px-4 py-3 text-sm leading-relaxed"}>
            {tr(m.text)}
          </div>
        ))}
        {pending && <p className="text-sm text-muted">{tr("Reading your records…")}</p>}
        {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{tr(error)}</p>}
        <div ref={endRef} />
      </div>
      <form className="flex gap-2 border-t border-line p-3" onSubmit={(e) => { e.preventDefault(); send(input); }}>
        <label htmlFor="ask" className="sr-only">{tr("Your question")}</label>
        <input id="ask" className="input" value={input} onChange={(e) => setInput(e.target.value)} placeholder={tr("Ask about your crops, batches, tasks or harvests…")} maxLength={2000} />
        <button className="btn btn-primary" type="submit" disabled={pending || !input.trim()}>{tr("Ask")}</button>
      </form>
    </div>
  );
}
