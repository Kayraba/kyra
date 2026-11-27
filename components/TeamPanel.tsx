"use client";
import { useT } from "@/i18n/client";
import { useActionState, useState, useTransition } from "react";
import { changeRoleAction, createInviteAction, removeMemberAction, revokeInviteAction } from "@/app/farm-actions";
import { ROLE_HELP, type Role } from "@/domain/permissions";
import { SubmitButton } from "./SubmitButton";

type Member = { user_id: string; name: string; email: string; role: Role };
type Invite = { id: string; role: Role; note: string | null; expires_at: string };

function RoleSelect({ farmId, m }: { farmId: string; m: Member }) {
  const tr = useT();
  const [state, action] = useActionState(changeRoleAction.bind(null, farmId, m.user_id), undefined);
  return (
    <form action={action} className="flex items-center gap-2">
      <label className="sr-only" htmlFor={`role-${m.user_id}`}>{tr("Role for")}{" "}{tr(m.name)}</label>
      <select id={`role-${m.user_id}`} name="role" defaultValue={m.role} className="select w-32" onChange={(e) => e.currentTarget.form?.requestSubmit()}>
        {(["owner", "manager", "worker", "viewer"] as const).map((r) => <option key={r} value={r}>{tr(r)}</option>)}
      </select>
      {state?.error && <span role="alert" className="text-xs text-red-700">{tr(state.error)}</span>}
    </form>
  );
}

export function TeamPanel({ farmId, me, members, invites, canManage, origin }: { farmId: string; me: string; members: Member[]; invites: Invite[]; canManage: boolean; origin: string }) {
  const tr = useT();
  const [state, action] = useActionState(createInviteAction.bind(null, farmId), undefined);
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const link = state?.data?.token ? `${origin}/invite/${state.data.token}` : null;
  return (
    <div className="space-y-6">
      <div className="card divide-y divide-line">
        {members.map((m) => (
          <div key={m.user_id} className="flex flex-wrap items-center gap-3 p-4">
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{tr(m.name)}{m.user_id === me && <span className="ml-2 text-xs font-normal text-muted">{tr("(you)")}</span>}</p>
              <p className="text-sm text-muted">{m.email}</p>
            </div>
            {canManage ? <RoleSelect farmId={farmId} m={m} /> : <span className="chip first-letter:uppercase">{tr(m.role)}</span>}
            {(canManage || m.user_id === me) && (
              <button
                type="button"
                className="btn btn-danger btn-sm"
                disabled={pending}
                onClick={() => {
                  const self = m.user_id === me;
                  if (!confirm(self ? tr("Leave this farm? You will lose access to its records.") : tr("Remove {0} from this farm?", [m.name]))) return;
                  start(async () => {
                    const r = await removeMemberAction(farmId, m.user_id);
                    setErr(r?.error ?? null);
                  });
                }}
              >
                {m.user_id === me ? tr("Leave") : tr("Remove")}
              </button>
            )}
          </div>
        ))}
      </div>
      {err && <p role="alert" className="text-sm text-red-700">{tr(err)}</p>}

      <dl className="grid gap-2 text-sm sm:grid-cols-2">
        {(Object.keys(ROLE_HELP) as Role[]).map((r) => (
          <div key={r} className="rounded-xl bg-white/60 p-3"><dt className="font-semibold first-letter:uppercase">{tr(r)}</dt><dd className="text-muted">{tr(ROLE_HELP[r])}</dd></div>
        ))}
      </dl>

      {canManage && (
        <div className="card p-5">
          <h3 className="font-display text-lg font-semibold text-forest-900">{tr("Invite someone")}</h3>
          <p className="mb-4 text-sm text-muted">{tr("Creates a private link that works once and expires in 7 days. Send it by WhatsApp, SMS or email.")}</p>
          <form action={action} className="flex flex-wrap items-end gap-3">
            <div>
              <label className="label" htmlFor="inv-role">{tr("Role")}</label>
              <select id="inv-role" name="role" className="select w-36" defaultValue="worker">
                <option value="worker">{tr("worker")}</option>
                <option value="manager">{tr("manager")}</option>
                <option value="viewer">{tr("viewer")}</option>
              </select>
            </div>
            <div className="min-w-48 flex-1">
              <label className="label" htmlFor="inv-note">{tr("Who is it for? (optional)")}</label>
              <input id="inv-note" name="note" className="input" placeholder={tr("e.g. Mehmet, field team")} maxLength={120} />
            </div>
            <SubmitButton pending={tr("Creating…")}>{tr("Create invite link")}</SubmitButton>
          </form>
          {state?.error && <p role="alert" className="mt-3 text-sm text-red-700">{tr(state.error)}</p>}
          {link && (
            <div className="mt-4 rounded-xl border border-forest-100 bg-forest-50 p-4">
              <p className="text-sm text-forest-800">{tr(state?.ok)}</p>
              <div className="mt-2 flex gap-2">
                <input readOnly className="input font-mono text-xs" value={link} aria-label={tr("Invite link")} onFocus={(e) => e.currentTarget.select()} />
                <button type="button" className="btn btn-primary" onClick={async () => { await navigator.clipboard.writeText(link); setCopied(true); }}>{copied ? tr("Copied") : tr("Copy")}</button>
              </div>
            </div>
          )}
          {invites.length > 0 && (
            <div className="mt-5">
              <p className="mb-2 text-sm font-semibold">{tr("Waiting to be used")}</p>
              <ul className="space-y-2">
                {invites.map((i) => (
                  <li key={i.id} className="flex items-center justify-between gap-3 rounded-xl bg-paper px-3 py-2 text-sm">
                    <span><span className="first-letter:uppercase">{tr(i.role)}</span>{i.note ? ` · ${i.note}` : ""}{" "}{tr("· expires")}{" "}{new Date(i.expires_at).toLocaleDateString(tr.intl)}</span>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => start(() => revokeInviteAction(farmId, i.id))}>{tr("Cancel")}</button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
