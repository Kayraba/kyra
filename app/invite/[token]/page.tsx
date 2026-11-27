import { getT } from "@/i18n/server";
import Link from "next/link";
import { getCurrentUser } from "@/server/auth";
import { getDb } from "@/server/db";
import { peekInvite } from "@/server/farms";
import { acceptInviteAction } from "@/app/farm-actions";
import { AuthShell } from "@/components/AuthShell";
import { ROLE_HELP } from "@/domain/permissions";

export default async function Invite({ params }: { params: Promise<{ token: string }> }) {
  const tr = await getT();
  const { token } = await params;
  const inv = await peekInvite(await getDb(), token);
  const user = await getCurrentUser();
  if (!inv)
    return (
      <AuthShell title={tr("Invite not valid")} subtitle={tr("This link has expired, was already used, or was cancelled.")}>
        <p className="text-sm text-muted">{tr("Ask the farm owner for a new invite link.")}</p>
        <Link href="/" className="btn btn-secondary mt-6">{tr("Go to Kyra")}</Link>
      </AuthShell>
    );
  return (
    <AuthShell title={tr("Join {0}", [inv.farm_name])} subtitle={tr("You've been invited as a {0}. {1}", [inv.role, ROLE_HELP[inv.role]])}>
      {user ? (
        <form action={acceptInviteAction.bind(null, token)}>
          <p className="mb-4 text-sm text-muted">{tr("Signed in as")}{" "}{user.email}.</p>
          <button className="btn btn-primary btn-lg w-full" type="submit">{tr("Join farm")}</button>
        </form>
      ) : (
        <div className="space-y-3">
          <Link href={`/signup?invite=${token}`} className="btn btn-primary btn-lg w-full">{tr("Create an account and join")}</Link>
          <Link href={`/signin?next=/invite/${token}`} className="btn btn-secondary btn-lg w-full">{tr("I already have an account")}</Link>
        </div>
      )}
    </AuthShell>
  );
}
