"use client";
import { useT } from "@/i18n/client";
import { useActionState } from "react";
import Link from "next/link";
import { signInAction, signUpAction, type FormState } from "@/app/auth-actions";
import { SubmitButton } from "./SubmitButton";

function ErrorBox({ state }: { state: FormState }) {
  const tr = useT();
  if (!state?.error) return null;
  return (
    <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
      {tr(state.error)}
    </div>
  );
}

export function SignInForm({ next }: { next?: string }) {
  const tr = useT();
  const [state, action] = useActionState(signInAction, undefined);
  return (
    <form action={action} className="space-y-4" noValidate>
      <ErrorBox state={state} />
      <input type="hidden" name="next" value={next ?? ""} />
      <div>
        <label className="label" htmlFor="email">{tr("Email")}</label>
        <input className="input" id="email" name="email" type="email" autoComplete="email" required defaultValue={state?.fields?.email} />
      </div>
      <div>
        <label className="label" htmlFor="password">{tr("Password")}</label>
        <input className="input" id="password" name="password" type="password" autoComplete="current-password" required />
      </div>
      <SubmitButton className="btn btn-primary btn-lg w-full" pending={tr("Signing in…")}>{tr("Sign in")}</SubmitButton>
      <p className="text-center text-sm text-muted">{tr("New to Kyra?")}{" "}
        <Link className="font-semibold text-forest-700 underline" href={next?.startsWith("/invite/") ? `/signup?invite=${next.slice(8)}` : "/signup"}>{tr("Create an account")}</Link>
      </p>
    </form>
  );
}

export function SignUpForm({ invite }: { invite?: string }) {
  const tr = useT();
  const [state, action] = useActionState(signUpAction, undefined);
  return (
    <form action={action} className="space-y-4" noValidate>
      <ErrorBox state={state} />
      <input type="hidden" name="invite" value={invite ?? ""} />
      <div>
        <label className="label" htmlFor="name">{tr("Your name")}</label>
        <input className="input" id="name" name="name" autoComplete="name" required defaultValue={state?.fields?.name} />
      </div>
      <div>
        <label className="label" htmlFor="email">{tr("Email")}</label>
        <input className="input" id="email" name="email" type="email" autoComplete="email" required defaultValue={state?.fields?.email} />
        <p className="hint">{tr("You'll use this to sign in. Kyra doesn't send marketing email.")}</p>
      </div>
      <div>
        <label className="label" htmlFor="password">{tr("Password")}</label>
        <input className="input" id="password" name="password" type="password" autoComplete="new-password" minLength={10} required />
        <p className="hint">{tr("At least 10 characters. A short sentence is easy to remember and hard to guess.")}</p>
      </div>
      <div>
        <label className="label" htmlFor="confirm">{tr("Type the password again")}</label>
        <input className="input" id="confirm" name="confirm" type="password" autoComplete="new-password" required />
      </div>
      <SubmitButton className="btn btn-primary btn-lg w-full" pending={tr("Creating your account…")}>{tr("Create account")}</SubmitButton>
      <p className="text-center text-sm text-muted">{tr("Already have an account?")}{" "}
        <Link className="font-semibold text-forest-700 underline" href={invite ? `/signin?next=/invite/${invite}` : "/signin"}>{tr("Sign in")}</Link>
      </p>
    </form>
  );
}
