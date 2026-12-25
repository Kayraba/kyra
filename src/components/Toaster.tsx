"use client";
import { useT } from "@/i18n/client";
import { Check, X } from "lucide-react";
import { useEffect, useState } from "react";

export interface ToastInput {
  message: string;
  detail?: string;
  /** Shown as an "Undo" button; the toast closes when it is pressed. */
  undo?: () => void | Promise<void>;
  tone?: "ok" | "error";
}
type Toast = ToastInput & { id: number };

const EVENT = "kyra:toast";
let seq = 0;

/** Show a short confirmation at the bottom of the screen. Safe to call from any client component. */
export function toast(input: ToastInput) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<ToastInput>(EVENT, { detail: input }));
}

export function Toaster() {
  const tr = useT();
  const [items, setItems] = useState<Toast[]>([]);
  useEffect(() => {
    const on = (e: Event) => {
      const t: Toast = { ...(e as CustomEvent<ToastInput>).detail, id: ++seq };
      setItems((xs) => [...xs.slice(-2), t]);
      window.setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== t.id)), t.undo ? 8000 : 4500);
    };
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  const close = (id: number) => setItems((xs) => xs.filter((x) => x.id !== id));
  return (
    <div className="toaster no-print" role="status" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className={`toast ${t.tone === "error" ? "toast-error" : ""}`}>
          <span className="toast-icon" aria-hidden="true">{t.tone === "error" ? <X className="h-3.5 w-3.5" strokeWidth={3} /> : <Check className="h-3.5 w-3.5" strokeWidth={3} />}</span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold leading-snug">{tr(t.message)}</p>
            {t.detail && <p className="text-[0.8rem] leading-snug opacity-80">{tr(t.detail)}</p>}
          </div>
          {t.undo && (
            <button
              type="button"
              className="toast-undo"
              onClick={() => {
                close(t.id);
                void t.undo!();
              }}
            >{tr("Undo")}</button>
          )}
          <button type="button" className="toast-close" aria-label={tr("Dismiss")} onClick={() => close(t.id)}><X className="h-4 w-4" aria-hidden="true" /></button>
        </div>
      ))}
    </div>
  );
}
