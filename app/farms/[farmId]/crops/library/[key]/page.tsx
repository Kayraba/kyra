import { getT } from "@/i18n/server";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { loadFarm } from "@/server/page";
import { farmLibraryKeys } from "@/server/cropbook";
import { libraryByKey } from "@/domain/library";
import { can } from "@/domain/permissions";
import { CropProfileCard } from "@/components/CropProfileCard";
import { AddFromLibrary } from "@/components/AddFromLibrary";
import { Hint } from "@/components/ui";

export async function generateMetadata(): Promise<Metadata> {
  const tr = await getT();
  return { title: tr("Crop profile") };
}

export default async function LibraryCrop({ params }: { params: Promise<{ farmId: string; key: string }> }) {
  const tr = await getT();
  const { farmId, key } = await params;
  const { db, role } = await loadFarm(farmId);
  const c = libraryByKey(key);
  if (!c) notFound();
  const have = await farmLibraryKeys(db, farmId);
  return (
    <div className="max-w-6xl">
      <Link href={`/farms/${farmId}/crops/library`} className="mb-3 inline-block text-sm text-forest-700 hover:underline">{tr("Back to the crop library")}</Link>
      {can(role, "records.edit") && (
        <div className="card mb-5 p-5">
          <AddFromLibrary farmId={farmId} libKey={c.key} name={c.name} already={have.has(c.key)} />
          <Hint className="mt-3">{tr("Adds this crop with its stages, worker checks and feeding plan to your farm. You can change anything afterwards — your own experience on your land comes first.")}</Hint>
        </div>
      )}
      <CropProfileCard
        title={tr(c.name)}
        profile={c.profile}
        stages={c.stages}
        feeding={c.feeding}
        facts={[
          { label: tr("Family"), value: c.family },
          { label: tr("Nursery"), value: c.nurseryDays ? `${c.nurseryDays} days` : "Sown directly" },
          { label: tr("First harvest"), value: `~${c.daysToHarvest} days from sowing` },
          { label: tr("Spacing"), value: `${c.spacingCm} × ${c.rowSpacingCm} cm` },
        ]}
      />
      <p className="mt-4 text-xs text-muted">{tr("General guidance for warm-climate open-field growing. Not a substitute for local advice. Feeding amounts come from a soil test or the product label; Kyra never suggests chemical doses.")}</p>
    </div>
  );
}
