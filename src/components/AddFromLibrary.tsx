"use client";
import { useT } from "@/i18n/client";
import { useState, useTransition } from "react";
import { Plus } from "lucide-react";
import { addFromLibraryAction } from "@/app/farms/[farmId]/crop-actions";

export function AddFromLibrary({ farmId, libKey, name, already }: { farmId: string; libKey: string; name: string; already: boolean }) {
  const tr = useT();
  const [variety, setVariety] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="flex flex-wrap items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => setErr((await addFromLibraryAction(farmId, libKey, variety))?.error ?? null));
      }}
    >
      <div>
        <label className="label" htmlFor="lib-variety">{tr("Variety (optional)")}</label>
        <input id="lib-variety" className="input w-56" value={variety} onChange={(e) => setVariety(e.target.value)} placeholder={tr("e.g. Red Savina")} />
      </div>
      <button className="btn btn-primary" type="submit" disabled={pending}>
        <Plus className="h-4 w-4" aria-hidden="true" /> {pending ? tr("Adding…") : tr("Add {0} to my farm", [name])}
      </button>
      {already && !err && <p className="w-full text-sm text-muted">{tr("Already on your farm. Add it again only with a different variety name.")}</p>}
      {err && <p role="alert" className="w-full text-sm text-red-700">{tr(err)}</p>}
    </form>
  );
}
