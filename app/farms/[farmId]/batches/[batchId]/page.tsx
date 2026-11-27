import { getT } from "@/i18n/server";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { loadFarm } from "@/server/page";
import { getBatch } from "@/server/operations";
import { farmOptions } from "@/server/options";
import { AppError } from "@/server/errors";
import { can } from "@/domain/permissions";
import { cropLabel } from "@/domain/crops";
import { PageHeader } from "@/components/ui";
import { HarvestForm, LogForm } from "@/components/Forms";
import { YieldEstimate } from "@/components/YieldEstimate";
import { yieldEstimateForBatch } from "@/server/planning";
import { batchSchedule } from "@/server/cropbook";
import { ScheduleList } from "@/components/ScheduleList";
import { BatchEditor } from "@/components/BatchEditor";
import { batchEditorOptions } from "@/server/season";
import { applicationReport } from "@/server/fertiliser";
import { guideState } from "@/server/guides";
import { StageConfirm } from "@/components/StageConfirm";
import { StageEditor } from "@/components/StageEditor";
import { fmt } from "@/domain/fertiliser";
import { cropLabel as label } from "@/domain/crops";

export async function generateMetadata(): Promise<Metadata> {
  const tr = await getT();
  return { title: tr("Planting batch") };
}

export default async function BatchPage({ params }: { params: Promise<{ farmId: string; batchId: string }> }) {
  const tr = await getT();
  const { farmId, batchId } = await params;
  const { user, db, role, farm } = await loadFarm(farmId);
  const d = await getBatch(db, user.id, farmId, batchId).catch((e) => {
    if (e instanceof AppError && e.code === "not_found") notFound();
    throw e;
  });
  const opts = await farmOptions(db, farmId);
  const schedule = await batchSchedule(db, user.id, farmId, batchId);
  const editor = can(role, "records.edit") ? await batchEditorOptions(db, farmId) : null;
  const own = await guideState(db, user.id, farmId, { cropId: d.batch.crop_id, scope: "batch", plantingId: batchId });
  const fert = await applicationReport(db, user.id, farmId, { plantingId: batchId });
  const estimate = d.batch.status === "finished" || d.batch.status === "failed" ? null : await yieldEstimateForBatch(db, user.id, farmId, batchId);
  const b = d.batch;
  const base = `/farms/${farmId}`;
  const facts: [string, React.ReactNode][] = [
    ["Crop", <Link key="c" className="text-forest-700 underline" href={`${base}/crops/${b.crop_id}`}>{tr(cropLabel({ name: b.crop_name, variety: b.crop_variety }))}</Link>],
    ["Block", b.block_name ?? "—"],
    ["Sown in nursery", b.sown_on ? tr.date(b.sown_on) : schedule.sowing?.estimated ? tr("{0} (estimated)", [tr.date(schedule.sowing.date)]) : "—"],
    ["Planted on", tr.date(b.planted_on)],
    ["Quantity", b.quantity !== null ? `${b.quantity} ${b.quantity_unit ?? ""}` : "—"],
    ["Plant spacing", b.spacing_cm ? `${b.spacing_cm} cm` : "—"],
    ["Row spacing", b.row_spacing_cm ? `${b.row_spacing_cm} cm` : "—"],
    ["Block free from", b.ends_on ? tr.date(b.ends_on) : "—"],
    ["Expected harvest", d.harvest.date ? d.harvest.source === "crop" ? tr("{0} (estimated)", [tr.date(d.harvest.date)]) : tr.date(d.harvest.date) : d.harvest.source === "unknown" ? d.harvest.reason : "—"],
    ["Status", <span key="s" className="chip first-letter:uppercase">{tr(b.status)}</span>],
  ];
  const totals = new Map<string, number>();
  for (const h of d.harvests) totals.set(h.unit, (totals.get(h.unit) ?? 0) + h.quantity);
  return (
    <div>
      <Link href={`${base}/workbook?sheet=plantings`} className="mb-3 inline-block text-sm text-forest-700 hover:underline">{tr("← All batches")}</Link>
      <PageHeader
        title={tr("Batch {0}", [b.batch_code])}
        description={`${tr(cropLabel({ name: b.crop_name, variety: b.crop_variety }))}${d.stage.day !== null && d.stage.day >= 0 ? tr(" · day {0} from sowing", [d.stage.day]) : ""}`}
        actions={can(role, "records.edit") ? <a href="#edit" className="btn btn-secondary">{tr("Edit batch")}</a> : undefined}
      />
      {editor && (
        <details id="edit" className="card mb-6 p-5 [&[open]>summary]:mb-4">
          <summary className="cursor-pointer font-display text-xl font-semibold text-forest-900">{tr("Edit this batch")}</summary>
          <BatchEditor
            farmId={farmId}
            currency={farm.currency}
            showMoney={can(role, "finance.view")}
            crops={editor.crops}
            blocks={editor.blocks}
            batch={{
              id: b.id,
              revision: b.revision,
              values: {
                batch_code: b.batch_code,
                crop: label({ name: b.crop_name, variety: b.crop_variety }),
                block: b.block_name ?? "",
                sown_on: b.sown_on ?? "",
                planted_on: b.planted_on ?? "",
                quantity: b.quantity === null ? "" : String(b.quantity),
                quantity_unit: b.quantity_unit ?? "",
                spacing_cm: b.spacing_cm === null ? "" : String(b.spacing_cm),
                row_spacing_cm: b.row_spacing_cm === null ? "" : String(b.row_spacing_cm),
                watering: b.watering ?? "",
                expected_harvest_on: b.expected_harvest_on ?? "",
                ends_on: b.ends_on ?? "",
                status: b.status,
                notes: b.notes ?? "",
              },
            }}
          />
        </details>
      )}
      <div className="grid gap-6 xl:grid-cols-[1.2fr_1fr]">
        <div className="space-y-6">
          <dl className="card grid gap-4 p-5 text-sm sm:grid-cols-2 lg:grid-cols-4">
            {facts.map(([k, v]) => (
              <div key={k}>
                <dt className="text-xs font-semibold uppercase tracking-wide text-muted">{tr(k)}</dt>
                <dd className="mt-0.5">{v}</dd>
              </div>
            ))}
          </dl>
          {(b.watering || b.notes) && (
            <div className="card grid gap-4 p-5 text-sm sm:grid-cols-2">
              <div><p className="text-xs font-semibold uppercase tracking-wide text-muted">{tr("Watering for this batch")}</p><p className="mt-1 whitespace-pre-line">{b.watering ?? "—"}</p></div>
              <div><p className="text-xs font-semibold uppercase tracking-wide text-muted">{tr("Notes")}</p><p className="mt-1 whitespace-pre-line">{b.notes ?? "—"}</p></div>
            </div>
          )}
          <section>
            <h2 className="mb-3 font-display text-2xl font-semibold text-forest-900">{tr("Schedule: nursery to harvest")}</h2>
            <ScheduleList farmId={farmId} batchId={batchId} items={schedule.items} today={d.today} canManage={can(role, "tasks.manage")} canRecord={can(role, "applications.record")} estimated={!!schedule.sowing?.estimated} />
          </section>
          <section>
            <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
              <h2 className="font-display text-2xl font-semibold text-forest-900">{tr("Fertiliser applied")}</h2>
              {can(role, "applications.record") && <Link className="btn btn-secondary btn-sm" href={`${base}/fertiliser?batch=${b.id}#record`}>{tr("Record an application")}</Link>}
            </div>
            {fert.rows.length === 0 ? (
              <p className="card p-5 text-sm text-muted">{tr("Nothing recorded for this batch yet.")}</p>
            ) : (
              <>
                {fert.byBatch[0] && (
                  <p className="mb-3 text-sm">{tr("Total:")}{" "}<strong>N {tr(fmt(fert.byBatch[0].n, 2))}{" "}{tr("kg")}</strong> · <strong>P₂O₅ {tr(fmt(fert.byBatch[0].p, 2))}{" "}{tr("kg")}</strong> · <strong>K₂O {tr(fmt(fert.byBatch[0].k, 2))}{" "}{tr("kg")}</strong>
                    {fert.byBatch[0].perHa && <span className="text-muted"> — {fert.byBatch[0].perHa.n} · {fert.byBatch[0].perHa.p} · {fert.byBatch[0].perHa.k}{" "}{tr("kg per hectare over")}{" "}{tr(fmt(fert.byBatch[0].areaM2!, 0))} m²</span>}
                    {fert.byBatch[0].unknown > 0 && <span className="text-clay"> ({fert.byBatch[0].unknown}{" "}{tr("liquid not counted: no density)")}</span>}
                  </p>
                )}
                <ul className="card divide-y divide-line text-sm">
                  {fert.rows.slice(0, 30).map((a) => (
                    <li key={a.id} className="flex flex-wrap justify-between gap-x-4 gap-y-1 px-4 py-2.5">
                      <span>{tr.date(a.applied_on)} · {tr(a.product)}{a.notes ? <span className="text-muted"> · {tr(a.notes)}</span> : null}</span>
                      <span className="font-semibold">{tr(fmt(a.amount))} {tr(a.unit)}{a.productPerHa !== null && <span className="font-normal text-muted"> · {tr(fmt(a.productPerHa, 1))} {tr(a.productUnit)}{tr("/ha")}</span>}</span>
                    </li>
                  ))}
                </ul>
                {fert.rows.length > 30 && <p className="mt-2 text-sm"><Link className="text-forest-700 underline" href={`${base}/fertiliser?batch=${b.id}`}>{tr("All")}{" "}{fert.rows.length}{" "}{tr("applications")}</Link></p>}
              </>
            )}
          </section>
          <section>
            <h2 className="mb-3 font-display text-2xl font-semibold text-forest-900">{tr("Stages")}</h2>
            {d.guide && (
              <div className="card mb-3 p-4 text-sm">
                <p>
                  <span className="chip mr-2">{d.guide.scope === "batch" ? tr("This batch's own guide") : d.guide.scope === "block" ? tr("Guide for {0}", [b.block_name ?? tr("this block")]) : tr("Crop guide")}{" "}{tr("· version")}{" "}{d.guide.version}</span>
                  {!d.guide.reviewed && <span className="text-clay">{tr("From the crop library — not reviewed by the owner yet.")}</span>}
                </p>
                {d.stage.confirmed ? (
                  <p className="mt-2">
                    <strong>{tr(d.stage.confirmed.stage_name)}</strong>{" "}{tr("— confirmed in the field by")}{" "}{d.stage.confirmed.confirmed_by_name ?? tr("someone")}{" "}{tr("on")}{" "}{tr.date(d.stage.confirmed.confirmed_on)}: “{tr(d.stage.confirmed.observation)}”
                    <span className="block text-muted">{tr("The calendar alone would say:")}{" "}{d.stage.estimated?.name ?? tr("no stage yet")}.</span>
                  </p>
                ) : (
                  <p className="mt-2 text-muted">{d.stage.current ? <>{tr("Estimated from the calendar:")}{" "}<strong className="text-ink">{tr(d.stage.current.name)}</strong>{tr(". Nobody has confirmed it in the field.")}</> : tr("No stage yet by the calendar.")}</p>
                )}
                {can(role, "records.edit") && <StageConfirm farmId={farmId} batchId={batchId} stages={d.stages.map((x) => ({ id: x.id, name: x.name }))} current={d.stage.current?.id ?? null} confirmed={!!d.stage.confirmed} />}
              </div>
            )}
            {d.stages.length === 0 ? (
              <p className="card p-5 text-sm text-muted">{tr("No published stage guide for this crop yet.")}{" "}<Link className="font-medium text-forest-700 underline" href={`${base}/crops/${b.crop_id}`}>{tr("Open the crop guide")}</Link>.</p>
            ) : (
              <ol className="space-y-2">
                {d.stages.map((s) => {
                  const current = d.stage.current?.id === s.id;
                  return (
                    <li key={s.id} className={`card p-4 text-sm ${current ? "border-forest-500 ring-2 ring-forest-100" : ""}`}>
                      <p className="font-semibold">
                        {tr(s.name)} <span className="font-normal text-muted">{tr("· from day")}{" "}{s.startsDay}{d.sowing ? ` (${tr.date(addDaysSafe(d.sowing.date, s.startsDay))})` : ""}</span>
                        {current && <span className="chip ml-2">{tr("Now")}</span>}
                      </p>
                      {current && (
                        <div className="mt-2 space-y-1">
                          {s.instructions && <p className="whitespace-pre-line"><strong>{tr("Do:")}</strong> {tr(s.instructions)}</p>}
                          {s.workerChecks && <p className="whitespace-pre-line"><strong>{tr("Check:")}</strong> {tr(s.workerChecks)}</p>}
                          {s.askOwnerWhen && <p className="whitespace-pre-line text-clay"><strong>{tr("Ask the owner if:")}</strong> {tr(s.askOwnerWhen)}</p>}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
          {can(role, "records.edit") && (
            <details className="card p-5">
              <summary className="cursor-pointer font-semibold">{tr("A separate guide for this batch only")}{own.published ? tr(" (version {0} in use)", [own.published.version]) : own.draft ? tr(" (draft)") : ""}</summary>
              <p className="my-3 text-sm text-muted">{tr("Use this when this batch must be handled differently. Once published, it replaces the crop's guide for this batch only.")}</p>
              <StageEditor farmId={farmId} target={{ cropId: b.crop_id, scope: "batch", plantingId: b.id }} published={own.published} draft={own.draft} canEdit canPublish={own.canPublish} startFrom={d.guide?.stages} />
            </details>
          )}
          <section>
            <h2 className="mb-3 font-display text-2xl font-semibold text-forest-900">{tr("Field log")}</h2>
            {d.logs.length === 0 ? <p className="text-sm text-muted">{tr("No notes for this batch yet.")}</p> : (
              <ul className="space-y-2">
                {d.logs.map((l) => (
                  <li key={l.id} className="card p-4 text-sm">
                    <p className="whitespace-pre-line">{tr(l.note)}</p>
                    <p className="mt-1 text-xs text-muted">{tr.date(l.logged_on)} · {tr(l.kind)} · {l.recorded_by_name ?? "—"}{l.needs_owner && !l.resolved_at ? tr(" · waiting for owner") : ""}</p>
                  </li>
                ))}
              </ul>
            )}
            {can(role, "logs.write") && (
              <details className="card mt-3 p-5">
                <summary className="cursor-pointer font-semibold">{tr("+ Add a note for this batch")}</summary>
                <div className="mt-4"><LogForm farmId={farmId} today={d.today} batches={opts.batches} blocks={opts.blocks} defaultBatch={b.id} /></div>
              </details>
            )}
          </section>
        </div>
        <section>
          {estimate && (
            <div className="mb-6">
              <h2 className="mb-3 font-display text-2xl font-semibold text-forest-900">{tr("Yield estimate")}</h2>
              <YieldEstimate items={estimate} perBatch />
            </div>
          )}
          <h2 className="mb-3 font-display text-2xl font-semibold text-forest-900">{tr("Harvests")}</h2>
          {totals.size > 0 && (
            <p className="mb-3 text-sm">{tr("Total:")}{" "}{[...totals].map(([u, q]) => `${Math.round(q * 1000) / 1000} ${u}`).join(" · ")}</p>
          )}
          {can(role, "harvests.record") && (
            <div className="card mb-4 p-5"><HarvestForm farmId={farmId} today={d.today} batches={opts.batches} defaultBatch={b.id} /></div>
          )}
          <ul className="space-y-2">
            {d.harvests.map((h) => (
              <li key={h.id} className="card flex justify-between gap-3 p-3 text-sm">
                <span>{tr.date(h.harvested_on)}{h.grade ? tr(" · grade {0}", [h.grade]) : ""}{h.notes ? ` · ${h.notes}` : ""}</span>
                <span className="font-semibold">{h.quantity} {tr(h.unit)}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

function addDaysSafe(iso: string, n: number) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
