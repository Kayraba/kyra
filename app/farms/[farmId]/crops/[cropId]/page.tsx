import { getT } from "@/i18n/server";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { loadFarm } from "@/server/page";
import { getCrop } from "@/server/operations";
import { AppError } from "@/server/errors";
import { can } from "@/domain/permissions";
import { cropLabel } from "@/domain/crops";
import { PageHeader } from "@/components/ui";
import { StageEditor } from "@/components/StageEditor";
import { YieldEstimate } from "@/components/YieldEstimate";
import { yieldEstimateForCrop } from "@/server/planning";
import { getFeedPlan } from "@/server/cropbook";
import { guideState } from "@/server/guides";
import { farmOptions } from "@/server/options";
import { listFertilisers } from "@/server/fertiliser";
import { CropProfileCard } from "@/components/CropProfileCard";
import { FeedPlanEditor } from "@/components/FeedPlanEditor";

export async function generateMetadata(): Promise<Metadata> {
  const tr = await getT();
  return { title: tr("Crop guide") };
}

export default async function CropPage({ params, searchParams }: { params: Promise<{ farmId: string; cropId: string }>; searchParams: Promise<{ added?: string; block?: string }> }) {
  const tr = await getT();
  const { farmId, cropId } = await params;
  const { added, block: forBlock } = await searchParams;
  const { user, db, role, farm } = await loadFarm(farmId);
  const data = await getCrop(db, user.id, farmId, cropId).catch((e) => {
    if (e instanceof AppError && e.code === "not_found") notFound();
    throw e;
  });
  const { crop, stages } = data;
  const blocks = (await farmOptions(db, farmId)).blocks;
  const block = blocks.find((b) => b.id === forBlock) ?? null;
  const target = block ? { cropId, scope: "block" as const, blockId: block.id } : { cropId, scope: "crop" as const };
  const guide = await guideState(db, user.id, farmId, target);
  const feed = await getFeedPlan(db, farmId, cropId);
  const products = (await listFertilisers(db, user.id, farmId)).map((f) => ({ id: f.id, name: f.name, unit: f.unit }));
  const facts = [
    ["Family", crop.family],
    ["Days to harvest", crop.days_to_harvest ? `${crop.days_to_harvest} from sowing` : null],
    ["Nursery", crop.nursery_days ? `${crop.nursery_days} days` : crop.nursery_days === 0 ? "Sown directly" : null],
    ["Germination", crop.germination_pct ? `${crop.germination_pct}%` : null],
    ["Expected yield", crop.yield_per_plant ? `${crop.yield_per_plant} ${crop.yield_unit ?? ""} per plant` : null],
    ["Planned price", crop.planned_price_minor !== null ? `${tr.money(crop.planned_price_minor, farm.currency)} per ${crop.yield_unit ?? "unit"}` : null],
    ["Plant spacing", crop.spacing_cm ? `${crop.spacing_cm} cm` : null],
    ["Row spacing", crop.row_spacing_cm ? `${crop.row_spacing_cm} cm` : null],
    ["Default watering", crop.watering],
  ] as const;
  return (
    <div>
      <Link href={`/farms/${farmId}/crops`} className="mb-3 inline-block text-sm text-forest-700 hover:underline">{tr("← All crop guides")}</Link>
      <PageHeader
        title={tr(cropLabel(crop))}
        guide="guides"
        description={tr("Stages, feeding plan and notes for this crop — in your own words.")}
        actions={<Link href={`/farms/${farmId}/workbook?sheet=crops`} className="btn btn-secondary">{tr("Edit crop details")}</Link>}
      />
      {added && <p role="status" className="mb-4 rounded-xl border border-forest-100 bg-forest-50 px-4 py-3 text-sm text-forest-800">{tr("Added from the crop library with its stages and feeding plan. It's your copy now — change anything below to fit your land.")}</p>}
      {crop.profile && (
        <div className="mb-8">
          <CropProfileCard
            title={tr(cropLabel(crop))}
            profile={crop.profile}
            stages={stages}
            feeding={feed}
            facts={[
              { label: tr("Family"), value: crop.family ?? "—" },
              { label: tr("Nursery"), value: crop.nursery_days ? `${crop.nursery_days} days` : "Sown directly" },
              { label: tr("First harvest"), value: crop.days_to_harvest ? `~${crop.days_to_harvest} days` : "—" },
              { label: tr("Spacing"), value: crop.spacing_cm && crop.row_spacing_cm ? `${crop.spacing_cm} × ${crop.row_spacing_cm} cm` : "—" },
            ]}
          />
        </div>
      )}
      <dl className="card mb-6 grid gap-4 p-5 text-sm sm:grid-cols-3 lg:grid-cols-5">
        {facts.map(([k, v]) => (
          <div key={k}>
            <dt className="text-xs font-semibold uppercase tracking-wide text-muted">{tr(k)}</dt>
            <dd className="mt-0.5 whitespace-pre-line">{v != null ? tr(v) : <span className="text-muted">—</span>}</dd>
          </div>
        ))}
      </dl>
      {crop.notes && <p className="card mb-6 whitespace-pre-line p-5 text-sm">{tr(crop.notes)}</p>}
      <h2 className="mb-3 font-display text-2xl font-semibold text-forest-900">{tr("Yield from your history")}</h2>
      <div className="mb-8"><YieldEstimate items={await yieldEstimateForCrop(db, user.id, farmId, cropId)} perBatch={false} /></div>
      <h2 className="mb-3 font-display text-2xl font-semibold text-forest-900">{tr("Feeding plan")}</h2>
      <div className="mb-8"><FeedPlanEditor farmId={farmId} cropId={cropId} initial={feed} products={products} canEdit={can(role, "records.edit")} /></div>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <h2 className="font-display text-2xl font-semibold text-forest-900">{tr("Stage guide")}{block ? tr(" — only for {0}", [block.label]) : ""}</h2>
        {blocks.length > 0 && (
          <form method="get" className="flex items-end gap-2">
            <div>
              <label className="label" htmlFor="for">{tr("Guide for")}</label>
              <select id="for" name="block" className="select min-h-9 py-1" defaultValue={block?.id ?? ""}>
                <option value="">{tr("Every block (the crop's guide)")}</option>
                {blocks.map((b) => <option key={b.id} value={b.id}>{tr("Only")}{" "}{tr(b.label)}</option>)}
              </select>
            </div>
            <button className="btn btn-secondary btn-sm" type="submit">{tr("Show")}</button>
          </form>
        )}
      </div>
      {block && <p className="mb-3 text-sm text-muted">{tr("Batches of this crop in")}{" "}{tr(block.label)}{" "}{tr("follow this guide instead of the crop's once it is published. Other blocks are not affected.")}</p>}
      <StageEditor key={block?.id ?? "crop"} farmId={farmId} target={target} published={guide.published} draft={guide.draft} canEdit={can(role, "records.edit")} canPublish={guide.canPublish} />
      {guide.history.length > 1 && (
        <details className="mt-6 text-sm">
          <summary className="cursor-pointer font-semibold text-forest-800">{tr("Earlier versions (")}{guide.history.length - 1})</summary>
          <ul className="card mt-2 divide-y divide-line">
            {guide.history.slice(1).map((v) => (
              <li key={v.id} className="px-4 py-3">
                <p className="font-semibold">{tr("Version")}{" "}{v.version} <span className="font-normal text-muted">· {v.migrated ? tr("from before versions were kept") : tr("published {0}{1}", [v.published_at ? tr.date(v.published_at.slice(0, 10)) : "", v.published_by_name ? tr(" by {0}", [v.published_by_name]) : ""])}</span></p>
                <ul className="mt-1 space-y-0.5 text-muted">{v.stages.map((st) => <li key={st.id}>{tr("Day")}{" "}{st.startsDay} · <span className="text-ink">{tr(st.name)}</span>{st.instructions ? ` — ${tr(st.instructions)}` : ""}</li>)}</ul>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
