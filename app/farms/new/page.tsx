import { getT } from "@/i18n/server";
import type { Metadata } from "next";
import { requireUser } from "@/server/auth";
import { AppHeader } from "@/components/AppHeader";
import { FarmForm } from "@/components/FarmForm";
import { createFarmAction } from "@/app/farm-actions";

export async function generateMetadata(): Promise<Metadata> {
  const tr = await getT();
  return { title: tr("New farm") };
}

export default async function NewFarm() {
  const tr = await getT();
  const user = await requireUser();
  return (
    <>
      <AppHeader user={user} />
      <main id="main" className="mx-auto max-w-2xl px-5 py-10">
        <p className="chip mb-3">{tr("Step 1 of 4")}</p>
        <h1 className="font-display text-3xl font-semibold text-forest-900">{tr("Create your farm")}</h1>
        <p className="mb-8 mt-2 text-muted">{tr("You'll be its owner. You can invite family and workers later, and change all of this in Settings.")}</p>
        <div className="card p-6 md:p-8">
          <FarmForm action={createFarmAction} submitLabel={tr("Create farm")} />
        </div>
      </main>
    </>
  );
}
