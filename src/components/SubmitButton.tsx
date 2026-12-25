"use client";
import { useT } from "@/i18n/client";
import { useFormStatus } from "react-dom";

export function SubmitButton({ children, pending, className = "btn btn-primary" }: { children: React.ReactNode; pending?: string; className?: string }) {
  const tr = useT();
  const { pending: isPending } = useFormStatus();
  return (
    <button type="submit" className={className} disabled={isPending} aria-busy={isPending}>
      {isPending ? (pending ?? tr("Saving…")) : children}
    </button>
  );
}
