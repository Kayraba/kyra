import { getT } from "@/i18n/server";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/AuthShell";
import { SignUpForm } from "@/components/AuthForms";
import { getCurrentUser, signupAllowed } from "@/server/auth";

export async function generateMetadata(): Promise<Metadata> {
  const tr = await getT();
  return { title: tr("Create account") };
}

export default async function SignUp({ searchParams }: { searchParams: Promise<{ invite?: string }> }) {
  const tr = await getT();
  const { invite } = await searchParams;
  if (await getCurrentUser()) redirect(invite ? `/invite/${invite}` : "/farms");
  const allowed = signupAllowed() || !!invite;
  return (
    <AuthShell
      title={tr("Create your account")}
      subtitle={invite ? tr("You've been invited to a farm. Create an account to join it.") : tr("It takes a minute. Your account starts completely empty — you add your own farm and crops.")}
    >
      {allowed ? (
        <SignUpForm invite={invite} />
      ) : (
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">{tr("New sign-ups are switched off on this Kyra. Ask the farm owner to send you an invite link.")}</p>
      )}
    </AuthShell>
  );
}
