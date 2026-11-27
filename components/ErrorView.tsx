"use client";
import { useT } from "@/i18n/client";
import Link from "next/link";
import { RefreshCw } from "lucide-react";

export function ErrorView({ reset, digest, home = "/farms" }: { reset: () => void; digest?: string; home?: string }) {
  const tr = useT();
  return (
    <div role="alert" className="mx-auto max-w-lg py-16 text-center">
      <h1 className="font-display text-3xl font-semibold text-forest-900">{tr("Something went wrong")}</h1>
      <p className="mt-3 text-muted">{tr("This page couldn't load. Your records are safe — nothing was changed. Try again, and if it keeps happening, restart Kyra.")}</p>
      <div className="mt-6 flex justify-center gap-2">
        <button type="button" className="btn btn-primary" onClick={reset}><RefreshCw className="h-4 w-4" aria-hidden="true" />{" "}{tr("Try again")}</button>
        <Link href={home} className="btn btn-secondary">{tr("Go to your farms")}</Link>
      </div>
      {digest && <p className="mt-6 text-xs text-muted">{tr("Error reference:")}{" "}{tr(digest)}</p>}
    </div>
  );
}
