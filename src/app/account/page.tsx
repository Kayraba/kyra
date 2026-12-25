import { getT } from "@/i18n/server";
import type { Metadata } from "next";
import { requireUser } from "@/server/auth";
import { AppHeader } from "@/components/AppHeader";
import { PageHeader } from "@/components/ui";
import { PasswordForm } from "@/components/PasswordForm";
import { DeleteAccount } from "@/components/DataControls";

export async function generateMetadata(): Promise<Metadata> {
  const tr = await getT();
  return { title: tr("Your account") };
}

export default async function Account() {
  const tr = await getT();
  const user = await requireUser();
  return (
    <>
      <AppHeader user={user} />
      <main id="main" className="mx-auto max-w-2xl px-5 py-10">
        <PageHeader title={tr("Your account")} description={`${user.name} · ${user.email}`} />
        <h2 className="mb-3 font-display text-xl font-semibold text-forest-900">{tr("Change password")}</h2>
        <div className="card p-6"><PasswordForm /></div>
        <h2 className="mb-3 mt-10 font-display text-xl font-semibold text-red-800">{tr("Delete account")}</h2>
        <div className="card border-red-200 p-6"><DeleteAccount /></div>
      </main>
    </>
  );
}
