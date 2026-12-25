"use client";
import { useT } from "@/i18n/client";
import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { Upload } from "lucide-react";
import { deleteAccountAction, deleteFarmAction, type DataResult } from "@/app/data-actions";
import { SubmitButton } from "./SubmitButton";

export function RestoreFarm() {
  const tr = useT();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <form
      className="flex flex-wrap items-end gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        setBusy(true);
        setErr(null);
        try {
          const r = await fetch("/farms/restore", { method: "POST", body: fd });
          const j = await r.json();
          if (!r.ok) throw new Error(j.error || "Restore failed.");
          router.push(`/farms/${j.farmId}`);
        } catch (x) {
          setErr(x instanceof Error ? x.message : "Restore failed.");
          setBusy(false);
        }
      }}
    >
      <div>
        <label className="label" htmlFor="rs-file">{tr("Backup file (.json)")}</label>
        <input id="rs-file" name="file" type="file" accept=".json,application/json" required className="block text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-forest-700 file:px-3 file:py-2 file:font-semibold file:text-white" />
      </div>
      <div>
        <label className="label" htmlFor="rs-name">{tr("Name for the restored farm (optional)")}</label>
        <input id="rs-name" name="name" className="input w-64" placeholder={tr("e.g. Hillside")} />
      </div>
      <button className="btn btn-secondary" type="submit" disabled={busy}><Upload className="h-4 w-4" aria-hidden="true" /> {busy ? tr("Restoring…") : tr("Restore as a new farm")}</button>
      {err && <p role="alert" className="w-full text-sm text-red-700">{tr(err)}</p>}
    </form>
  );
}

export function DeleteFarm({ farmId, name }: { farmId: string; name: string }) {
  const tr = useT();
  const [state, action] = useActionState<DataResult, FormData>(deleteFarmAction.bind(null, farmId), undefined);
  return (
    <form action={action} className="space-y-3">
      <p className="text-sm">{tr("This permanently deletes")}{" "}<strong>{tr(name)}</strong>{" "}{tr("and all its records for everyone on the farm. Download a backup first.")}</p>
      <div>
        <label className="label" htmlFor="del-name">{tr("Type the farm's name to confirm")}</label>
        <input id="del-name" name="confirm" className="input max-w-sm" autoComplete="off" required />
      </div>
      <SubmitButton className="btn btn-danger" pending={tr("Deleting…")}>{tr("Delete this farm")}</SubmitButton>
      {state?.error && <p role="alert" className="text-sm text-red-700">{tr(state.error)}</p>}
    </form>
  );
}

export function DeleteAccount() {
  const tr = useT();
  const [state, action] = useActionState<DataResult, FormData>(deleteAccountAction, undefined);
  return (
    <form action={action} className="space-y-3">
      <p className="text-sm">{tr("Deletes your account. Farms where you are the only member are deleted too. On shared farms, your past entries stay but no longer show your name.")}</p>
      <div>
        <label className="label" htmlFor="del-pw">{tr("Your password")}</label>
        <input id="del-pw" name="password" type="password" className="input max-w-sm" autoComplete="current-password" required />
      </div>
      <SubmitButton className="btn btn-danger" pending={tr("Deleting…")}>{tr("Delete my account")}</SubmitButton>
      {state?.error && <p role="alert" className="text-sm text-red-700">{tr(state.error)}</p>}
    </form>
  );
}
