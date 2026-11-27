"use client";
import { useT } from "@/i18n/client";
import { useActionState } from "react";
import { changePasswordAction } from "@/app/farm-actions";
import { SubmitButton } from "./SubmitButton";

export function PasswordForm() {
  const tr = useT();
  const [state, action] = useActionState(changePasswordAction, undefined);
  return (
    <form action={action} className="space-y-4">
      {state?.error && <p role="alert" className="text-sm text-red-700">{tr(state.error)}</p>}
      {state?.ok && <p role="status" className="text-sm text-forest-700">{tr(state.ok)}</p>}
      <div><label className="label" htmlFor="cur">{tr("Current password")}</label><input id="cur" name="current" type="password" className="input" autoComplete="current-password" required /></div>
      <div><label className="label" htmlFor="new">{tr("New password")}</label><input id="new" name="next" type="password" className="input" autoComplete="new-password" minLength={10} required /></div>
      <div><label className="label" htmlFor="conf">{tr("New password again")}</label><input id="conf" name="confirm" type="password" className="input" autoComplete="new-password" required /></div>
      <SubmitButton>{tr("Change password")}</SubmitButton>
    </form>
  );
}
