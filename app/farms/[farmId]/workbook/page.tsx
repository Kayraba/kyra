import { getT } from "@/i18n/server";
import type { Metadata } from "next";
import { loadFarm } from "@/server/page";
import { loadWorkbook } from "@/server/workbook";
import { can } from "@/domain/permissions";
import { PageHeader } from "@/components/ui";
import { Workbook } from "@/components/Workbook";
import type { SheetKey } from "@/domain/workbook";

export async function generateMetadata(): Promise<Metadata> {
  const tr = await getT();
  return { title: tr("Workbook") };
}

export default async function WorkbookPage({ params, searchParams }: { params: Promise<{ farmId: string }>; searchParams: Promise<{ sheet?: string }> }) {
  const tr = await getT();
  const { farmId } = await params;
  const { sheet } = await searchParams;
  const { user, db, role } = await loadFarm(farmId);
  const wb = await loadWorkbook(db, user.id, farmId);
  const initialSheet: SheetKey = sheet === "plantings" || sheet === "blocks" ? sheet : "crops";
  // Remount the grid with fresh data after every save.
  const stamp = [...wb.crops, ...wb.plantings, ...wb.blocks].map((r) => `${r.id}.${r.revision}`).join(",");
  return (
    <div>
      <PageHeader
        title={tr("Workbook")}
        guide="workbook"
        description={tr("Your crops, batches and blocks as spreadsheets. Edit freely, then save once.")}
      />
      <Workbook key={stamp} farmId={farmId} initial={{ crops: wb.crops, plantings: wb.plantings, blocks: wb.blocks }} refs={wb.refs} canEdit={can(role, "records.edit")} initialSheet={initialSheet} />
    </div>
  );
}
