import { getT } from "@/i18n/server";
import type { Metadata } from "next";
import Link from "next/link";
import { loadFarm } from "@/server/page";
import { can } from "@/domain/permissions";
import { EmptyState, Hint, PageHeader } from "@/components/ui";
import { CropArt } from "@/components/CropArt";
import type { ArtKind } from "@/domain/library";

export async function generateMetadata(): Promise<Metadata> {
  const tr = await getT();
  return { title: tr("Crop guides") };
}

export default async function Crops({ params }: { params: Promise<{ farmId: string }> }) {
  const tr = await getT();
  const { farmId } = await params;
  const { db, role } = await loadFarm(farmId);
  const r = await db.query<{ id: string; name: string; variety: string; days_to_harvest: number | null; stages: number; batches: number; art: ArtKind | null }>(
    `SELECT c.id, c.name, c.variety, c.days_to_harvest, c.profile->>'art' AS art,
            (SELECT count(*)::int FROM crop_stages s WHERE s.crop_id=c.id AND s.farm_id=c.farm_id) AS stages,
            (SELECT count(*)::int FROM plantings p WHERE p.crop_id=c.id AND p.farm_id=c.farm_id AND p.archived_at IS NULL) AS batches
       FROM crops c WHERE c.farm_id=$1 AND c.archived_at IS NULL ORDER BY lower(c.name), lower(c.variety)`,
    [farmId],
  );
  const base = `/farms/${farmId}`;
  return (
    <div>
      <PageHeader
        title={tr("Crop guides")}
        guide="guides"
        description={tr("Your crops, each with your own stage-by-stage guide for workers.")}
        actions={
          <>
            <Link href={`${base}/crops/library`} className="btn btn-primary">{tr("Crop library")}</Link>
            {can(role, "records.edit") && <Link href={`${base}/workbook?sheet=crops`} className="btn btn-secondary">{tr("Add crops in the workbook")}</Link>}
          </>
        }
      />
      {r.rows.length === 0 ? (
        <EmptyState
          title={tr("No crops yet")}
          action={
            can(role, "records.edit") ? (
              <>
                <Link href={`${base}/crops/library`} className="btn btn-primary">{tr("Choose from the crop library")}</Link>
                <Link href={`${base}/workbook?sheet=crops`} className="btn btn-secondary">{tr("Type my own")}</Link>
              </>
            ) : undefined
          }
        >{tr("Pick ready-made crops (tomato, habanero, okra, lettuce and more) from the library, or type your own on the Crops sheet. Then write or adjust a stage guide for each one.")}</EmptyState>
      ) : (
        <>
          <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {r.rows.map((c) => (
              <li key={c.id}>
                <Link href={`${base}/crops/${c.id}`} className="card flex h-full gap-3 p-5 transition hover:border-forest-200 hover:shadow-md">
                  <CropArt kind={c.art} stage={5} size={56} />
                  <div className="min-w-0">
                  <p className="font-display text-lg font-semibold text-forest-900">{tr(c.name)}</p>
                  {c.variety && <p className="text-sm text-muted">{tr(c.variety)}</p>}
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {c.stages ? <span className="chip">{c.stages}{" "}{tr("stage")}{c.stages === 1 ? "" : "s"}</span> : <span className="chip chip-warn">{tr("No guide yet")}</span>}
                    <span className="chip chip-muted">{c.batches}{" "}{tr("batch")}{c.batches === 1 ? "" : tr("es")}</span>
                    {c.days_to_harvest && <span className="chip chip-muted">~{c.days_to_harvest}{" "}{tr("days to harvest")}</span>}
                  </div>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
          <Hint className="mt-6">{tr("A guide belongs to the crop, so every batch of that crop uses it. Each batch is placed in a stage by counting days from its own planting date.")}</Hint>
        </>
      )}
    </div>
  );
}
