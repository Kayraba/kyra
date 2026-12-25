"use client";
import { useT } from "@/i18n/client";
export function PrintButton() {
  const tr = useT();
  return <button type="button" className="btn btn-secondary btn-sm" onClick={() => window.print()}>{tr("Print")}</button>;
}
