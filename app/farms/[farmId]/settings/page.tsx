import { getT } from "@/i18n/server";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { loadFarm } from "@/server/page";
import { listInvites, listMembers } from "@/server/farms";
import { can } from "@/domain/permissions";
import { PageHeader } from "@/components/ui";
import { FarmForm } from "@/components/FarmForm";
import { TeamPanel } from "@/components/TeamPanel";
import { updateFarmAction } from "@/app/farm-actions";
import { FarmOptionsForm } from "@/components/FarmOptionsForm";
import { DeleteFarm } from "@/components/DataControls";

export async function generateMetadata(): Promise<Metadata> {
  const tr = await getT();
  return { title: tr("Team & settings") };
}

export default async function Settings({ params }: { params: Promise<{ farmId: string }> }) {
  const tr = await getT();
  const { farmId } = await params;
  const { user, db, role, farm } = await loadFarm(farmId);
  const members = await listMembers(db, user.id, farmId);
  const manage = can(role, "members.manage");
  const invites = manage ? await listInvites(db, user.id, farmId) : [];
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host") ?? "localhost:3000"}`;
  return (
    <div className="max-w-4xl">
      <PageHeader title={tr("Team & settings")} guide="team" description={tr("Who can use this farm, and what they're allowed to do.")} />
      <section className="mb-10">
        <h2 className="mb-3 font-display text-2xl font-semibold text-forest-900">{tr("Team")}</h2>
        <TeamPanel farmId={farmId} me={user.id} members={members} invites={invites} canManage={manage} origin={origin} />
      </section>
      {can(role, "farm.edit") && (
        <section className="mb-10">
          <h2 className="mb-3 font-display text-2xl font-semibold text-forest-900">{tr("Farm details")}</h2>
          <div className="card p-6"><FarmForm action={updateFarmAction.bind(null, farmId)} initial={farm} submitLabel={tr("Save farm details")} /></div>
        </section>
      )}
      {can(role, "farm.edit") && (
        <section className="mb-10" id="options">
          <h2 className="mb-3 font-display text-2xl font-semibold text-forest-900">{tr("Location, weather & planning")}</h2>
          <div className="card p-6"><FarmOptionsForm farmId={farmId} latitude={farm.latitude} longitude={farm.longitude} settings={farm.settings ?? {}} /></div>
        </section>
      )}
      <section>
        <h2 className="mb-3 font-display text-2xl font-semibold text-forest-900">{tr("Your data")}</h2>
        <div className="card space-y-5 p-6 text-sm">
          <div>
            <p className="font-semibold">{tr("Excel")}</p>
            <p className="text-muted">{tr("Crops, planting batches and blocks — to open in Excel or share.")}</p>
            <a className="btn btn-secondary mt-2" href={`/farms/${farmId}/workbook/export`} download>{tr("Download Excel")}</a>
          </div>
          {can(role, "farm.edit") && (
            <div>
              <p className="font-semibold">{tr("Full backup")}</p>
              <p className="text-muted">{tr("Everything on this farm in one file: crops, stages, feeding plans, batches, tasks, harvests, field log, sales and costs. Restore it from “Your farms” on any Kyra — including an online one — as a new farm.")}</p>
              <a className="btn btn-secondary mt-2 h-auto max-w-full whitespace-normal text-center" href={`/farms/${farmId}/backup`} download>{tr("Download full backup (.json)")}</a>
            </div>
          )}
        </div>
      </section>
      {role === "owner" && (
        <section className="mt-10">
          <h2 className="mb-3 font-display text-2xl font-semibold text-red-800">{tr("Delete farm")}</h2>
          <div className="card border-red-200 p-6"><DeleteFarm farmId={farmId} name={farm.name} /></div>
        </section>
      )}
    </div>
  );
}
