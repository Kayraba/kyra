import { getT, useT } from "@/i18n/server";
import type { Metadata } from "next";
import Link from "next/link";
import { Check, Download, FlaskConical, Leaf } from "lucide-react";
import { loadFarm } from "@/server/page";
import { applicationOptions, applicationReport, type NutrientTotal } from "@/server/fertiliser";
import { planText } from "@/server/cropbook";
import { can } from "@/domain/permissions";
import { isIsoDate } from "@/domain/dates";
import { METHOD_LABEL, fmt } from "@/domain/fertiliser";
import { EmptyState, Hint, PageHeader } from "@/components/ui";
import { ApplicationForm, DeleteApplicationButton } from "@/components/FertiliserForms";

export async function generateMetadata(): Promise<Metadata> {
  const tr = await getT();
  return { title: tr("Fertiliser") };
}
const DUE_SHOWN = 6;

function Totals({ title, first, rows, note }: { title: string; first: string; rows: NutrientTotal[]; note: string }) {
  const tr = useT();
  if (!rows.length) return null;
  return (
    <section>
      <h2 className="mb-1 font-display text-2xl font-semibold text-forest-900">{tr(title)}</h2>
      <p className="mb-3 text-sm text-muted">{tr(note)}</p>
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="bg-paper text-left text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="px-4 py-2">{tr(first)}</th>
              <th className="px-4 py-2 text-right">{tr("Times")}</th>
              <th className="px-4 py-2 text-right">{tr("N kg")}</th>
              <th className="px-4 py-2 text-right">{tr("P₂O₅ kg")}</th>
              <th className="px-4 py-2 text-right">{tr("K₂O kg")}</th>
              <th className="px-4 py-2 text-right">{tr("Per hectare (N · P₂O₅ · K₂O)")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((t) => (
              <tr key={t.id} className="border-t border-line">
                <td className="px-4 py-2"><span className="font-semibold">{tr(t.label)}</span>{t.sub && <span className="text-muted"> · {tr(t.sub)}</span>}</td>
                <td className="px-4 py-2 text-right">{t.applications}</td>
                <td className="px-4 py-2 text-right">{tr(fmt(t.n, 2))}</td>
                <td className="px-4 py-2 text-right">{tr(fmt(t.p, 2))}</td>
                <td className="px-4 py-2 text-right">{tr(fmt(t.k, 2))}</td>
                <td className="px-4 py-2 text-right">
                  {t.perHa ? <>{t.perHa.n} · {t.perHa.p} · {t.perHa.k}{" "}{tr("kg")}<span className="block text-xs text-muted">{tr("over")}{" "}{tr(fmt(t.areaM2!, 0))} m²</span></> : <span className="text-muted">{tr("no area known")}</span>}
                  {t.unknown > 0 && <span className="block text-xs text-clay">{tr("{0} liquid application{1} not counted (no density)", [t.unknown, t.unknown === 1 ? "" : "s"])}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default async function FertiliserPage({ params, searchParams }: { params: Promise<{ farmId: string }>; searchParams: Promise<{ from?: string; to?: string; batch?: string; block?: string; step?: string }> }) {
  const tr = await getT();
  const { farmId } = await params;
  const sp = await searchParams;
  const { user, db, role } = await loadFarm(farmId);
  const from = sp.from && isIsoDate(sp.from) ? sp.from : "";
  const to = sp.to && isIsoDate(sp.to) ? sp.to : "";
  const [opts, rep] = await Promise.all([applicationOptions(db, user.id, farmId), applicationReport(db, user.id, farmId, { from, to, plantingId: sp.batch, blockId: sp.block })]);
  const base = `/farms/${farmId}`;
  const canRecord = can(role, "applications.record");
  const canEdit = can(role, "records.edit");
  const filtered = !!(from || to || sp.batch || sp.block);
  const csv = `${base}/reports/export?type=fertiliser${from ? `&from=${from}` : ""}${to ? `&to=${to}` : ""}`;
  const shown = rep.rows.slice(0, 300);
  const due = (s: (typeof opts.steps)[number]) => {
    const late = s.date < opts.today;
    return (
      <li key={s.key} className="card flex flex-wrap items-center gap-x-4 gap-y-2 p-4 text-sm">
        <Leaf aria-hidden="true" className="h-4 w-4 flex-none text-clay" />
        <div className="min-w-0 flex-1 basis-56">
          <p className="font-semibold"><Link className="hover:underline" href={`${base}/batches/${s.batchId}`}>{tr(s.batchCode)}</Link>: {tr(s.title.replace(/^Feed: /, ""))}</p>
          <p className="text-muted">{tr(planText(s.plan) ?? s.details ?? "No product or rate on this step yet.")}</p>
        </div>
        <span className={`chip whitespace-nowrap ${late ? "chip-warn" : ""}`}>{late ? tr("Was due {0}", [tr.date(s.date)]) : s.date === opts.today ? tr("Today") : tr.date(s.date)}</span>
        {canRecord && <Link className="btn btn-secondary btn-sm" href={`${base}/fertiliser?batch=${s.batchId}&step=${encodeURIComponent(s.key)}#record`}>{tr("Record")}<span className="sr-only"> {tr(s.batchCode)} {tr(s.title)}</span></Link>}
      </li>
    );
  };
  return (
    <div>
      <PageHeader
        title={tr("Fertiliser")}
        guide="fertiliser"
        description={tr("What was applied, where and how much — with the nutrients added up for you.")}
        actions={
          <>
            <Link href={`${base}/fertiliser/products`} className="btn btn-secondary"><FlaskConical className="h-4 w-4" aria-hidden="true" />{" "}{tr("Products & what to buy")}</Link>
            {rep.rows.length > 0 && <a href={csv} className="btn btn-secondary"><Download className="h-4 w-4" aria-hidden="true" />{" "}{tr("CSV")}</a>}
          </>
        }
      />
      <div className="grid gap-8 xl:grid-cols-[1fr_420px]">
        <section className="min-w-0">
          {(opts.products.length === 0 || opts.steps.length === 0) && (
            <div className={`card p-5 ${opts.steps.length > 0 ? "mb-8" : ""}`}>
              <h2 className="font-display text-xl font-semibold text-forest-900">{tr("How it works")}</h2>
              <ol className="mt-3 space-y-3 text-sm">
                {(
                  [
                    [opts.products.length > 0, "Add the fertilisers you use", "Name and the three numbers on the bag.", canEdit ? { href: `${base}/fertiliser/products`, label: tr("Products") } : null],
                    [opts.plannedSteps > 0, "Put your product and your rate on a crop's feeding plan (optional)", "Kyra then shows the amount for every batch and what is due here.", canEdit ? { href: `${base}/crops`, label: tr("Crops & library") } : null],
                    [rep.rows.length > 0 || filtered, "Record each application", "Here, from a batch's schedule, or on a phone in Field mode — even without signal.", null],
                  ] as const
                ).map(([done, title, text, link], i) => (
                  <li key={title} className="flex gap-3">
                    <span aria-hidden="true" className={`mt-0.5 flex h-6 w-6 flex-none items-center justify-center rounded-full text-xs font-bold ${done ? "bg-forest-600 text-white" : "border border-line bg-white text-muted"}`}>{done ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : i + 1}</span>
                    <span>
                      <span className="font-semibold">{tr(title)}</span>{done && <span className="sr-only">{" "}{tr("(done)")}</span>}
                      <span className="block text-muted">{tr(text)}{link && <> <Link className="font-medium text-forest-700 underline" href={link.href}>{tr(link.label)}</Link></>}</span>
                    </span>
                  </li>
                ))}
              </ol>
              {opts.plannedSteps > 0 && opts.steps.length === 0 && <p className="mt-4 text-sm text-muted">{tr("No feeding steps are due in the next two weeks.")}</p>}
            </div>
          )}
          {opts.steps.length > 0 && (
            <>
              <h2 className="mb-1 font-display text-2xl font-semibold text-forest-900">{tr("Due from your feeding plans")}</h2>
              <p className="mb-3 text-sm text-muted">{tr("Steps from two weeks back to two weeks ahead that have no application recorded yet.")}</p>
              <ul className="space-y-2">{opts.steps.slice(0, DUE_SHOWN).map(due)}</ul>
              {opts.steps.length > DUE_SHOWN && (
                <details className="mt-2">
                  <summary className="cursor-pointer text-sm font-medium text-forest-700">{tr("Show")}{" "}{opts.steps.length - DUE_SHOWN}{" "}{tr("more")}</summary>
                  <ul className="mt-2 space-y-2">{opts.steps.slice(DUE_SHOWN).map(due)}</ul>
                </details>
              )}
            </>
          )}
        </section>
        {canRecord && (
          <aside>
            <div id="record" className="card scroll-mt-20 p-5">
              <h2 className="mb-1 font-display text-xl font-semibold text-forest-900">{tr("Record an application")}</h2>
              <Hint className="mb-4">{tr("Enter the total amount of product that went on. Pressing the button twice by accident records it once.")}</Hint>
              <ApplicationForm key={`${sp.step ?? ""}|${sp.batch ?? ""}|${sp.block ?? ""}`} farmId={farmId} options={opts} initial={{ stepKey: sp.step, batchId: sp.batch, blockId: sp.block }} canManageProducts={canEdit} />
            </div>
          </aside>
        )}
      </div>

      <div className="mt-10 space-y-10">
          <section>
            <h2 className="mb-3 font-display text-2xl font-semibold text-forest-900">{tr("Applied")}</h2>
            <form className="mb-4 flex flex-wrap items-end gap-3" method="get">
              <div><label className="label" htmlFor="from">{tr("From")}</label><input id="from" name="from" type="date" className="input" defaultValue={from} /></div>
              <div><label className="label" htmlFor="to">{tr("To")}</label><input id="to" name="to" type="date" className="input" defaultValue={to} /></div>
              <div className="min-w-44 flex-1 sm:flex-none">
                <label className="label" htmlFor="batch">{tr("Batch")}</label>
                <select id="batch" name="batch" className="select" defaultValue={sp.batch ?? ""}>
                  <option value="">{tr("All batches")}</option>
                  {opts.batches.map((b) => <option key={b.id} value={b.id}>{tr(b.label)}</option>)}
                </select>
              </div>
              <button className="btn btn-secondary" type="submit">{tr("Show")}</button>
              {filtered && <Link href={`${base}/fertiliser`} className="btn btn-ghost">{tr("Everything")}</Link>}
            </form>
            {rep.rows.length === 0 ? (
              filtered ? (
                <p className="card p-5 text-sm text-muted">{tr("No applications recorded for this selection.")}</p>
              ) : (
                <EmptyState title={tr("No applications recorded yet")}>
                  {opts.products.length === 0 ? tr("Start by adding the fertilisers you use (name and the three numbers on the bag). Then record each application here or from a phone in Field mode.") : tr("Record the first one with the form on this page, or from a phone in Field mode.")}
                </EmptyState>
              )
            ) : (
              <>
                <dl className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {([["Applications", String(rep.total.applications)], ["N", `${fmt(rep.total.n, 2)} kg`], ["P₂O₅", `${fmt(rep.total.p, 2)} kg`], ["K₂O", `${fmt(rep.total.k, 2)} kg`]] as const).map(([k, v]) => (
                    <div key={k} className="card p-4">
                      <dt className="text-xs font-semibold uppercase tracking-wide text-muted">{tr(k)}</dt>
                      <dd className="mt-1 font-display text-2xl font-semibold text-forest-900">{tr(v)}</dd>
                    </div>
                  ))}
                </dl>
                {rep.total.unknown > 0 && <Hint className="mb-4">{rep.total.unknown}{" "}{tr("application")}{rep.total.unknown === 1 ? tr(" of a liquid is") : tr("s of liquids are")}{" "}{tr("not in the nutrient totals because the product has no density. Add it under Products to include")}{" "}{rep.total.unknown === 1 ? tr("it") : tr("them")}.</Hint>}
                <div className="card overflow-x-auto">
                  <table className="w-full min-w-[760px] text-sm">
                    <thead className="bg-paper text-left text-xs uppercase tracking-wide text-muted">
                      <tr>
                        <th className="px-4 py-2">{tr("Date")}</th>
                        <th className="px-4 py-2">{tr("Product")}</th>
                        <th className="px-4 py-2 text-right">{tr("Amount")}</th>
                        <th className="px-4 py-2">{tr("Where")}</th>
                        <th className="px-4 py-2 text-right">{tr("N · P₂O₅ · K₂O kg")}</th>
                        <th className="px-4 py-2 text-right">{tr("Per hectare")}</th>
                        <th className="px-4 py-2">{tr("How / by")}</th>
                        {canEdit && <th className="px-2 py-2"><span className="sr-only">{tr("Remove")}</span></th>}
                      </tr>
                    </thead>
                    <tbody>
                      {shown.map((a) => (
                        <tr key={a.id} className="border-t border-line align-top">
                          <td className="whitespace-nowrap px-4 py-2">{tr.date(a.applied_on)}</td>
                          <td className="px-4 py-2"><span className="font-semibold">{tr(a.product)}</span>{a.scheduled && <span className="chip ml-2">{tr("planned step")}</span>}{a.notes && <span className="block text-xs text-muted">{tr(a.notes)}</span>}</td>
                          <td className="whitespace-nowrap px-4 py-2 text-right font-semibold">{tr(fmt(a.amount))} {tr(a.unit)}</td>
                          <td className="px-4 py-2">
                            {a.planting_id ? <Link className="text-forest-700 underline" href={`${base}/batches/${a.planting_id}`}>{a.batch_code}</Link> : null}
                            {a.planting_id && a.crop ? ` · ${tr(a.crop)}` : ""}
                            {a.block_name && <span className={a.planting_id ? "block text-xs text-muted" : ""}>{tr(a.block_name)}</span>}
                          </td>
                          <td className="whitespace-nowrap px-4 py-2 text-right">{a.nutrients ? `${fmt(a.nutrients.n, 2)} · ${fmt(a.nutrients.p, 2)} · ${fmt(a.nutrients.k, 2)}` : <span className="text-muted">{tr("no density")}</span>}</td>
                          <td className="whitespace-nowrap px-4 py-2 text-right">{a.productPerHa !== null ? <>{tr(fmt(a.productPerHa, 1))} {tr(a.productUnit)}<span className="block text-xs text-muted">{tr("over")}{" "}{tr(fmt(a.area_m2!, 0))} m²</span></> : <span className="text-muted">—</span>}</td>
                          <td className="px-4 py-2">{tr(METHOD_LABEL[a.method]).replace(/ \(.*\)$/, "")}<span className="block text-xs text-muted">{a.recorded_by_name ?? "—"}</span></td>
                          {canEdit && <td className="px-2 py-1.5 text-right"><DeleteApplicationButton farmId={farmId} id={a.id} label={`${tr.date(a.applied_on)} · ${fmt(a.amount)} ${a.unit} ${a.product}${a.batch_code ? ` · ${a.batch_code}` : a.block_name ? ` · ${a.block_name}` : ""}`} /></td>}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {rep.rows.length > shown.length && <p className="mt-2 text-sm text-muted">{tr("Showing the latest")}{" "}{shown.length}{" "}{tr("of")}{" "}{rep.rows.length}{tr(". Narrow the dates, or download the CSV for all of them. Totals include all")}{" "}{rep.rows.length}.</p>}
              </>
            )}
          </section>

          <Totals title={tr("Nutrients per batch")} first="Batch" rows={rep.byBatch} note={tr("Per hectare uses the ground the batch covers: its plants × spacing, or its block's area when those aren't filled in.")} />
          <Totals title={tr("Nutrients per block")} first="Block" rows={rep.byBlock} note={tr("Everything applied in the block, over the block's whole area.")} />

          {rep.byProduct.length > 0 && (
            <section>
              <h2 className="mb-3 font-display text-2xl font-semibold text-forest-900">{tr("Product used")}</h2>
              <div className="card overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-paper text-left text-xs uppercase tracking-wide text-muted">
                    <tr><th className="px-4 py-2">{tr("Product")}</th><th className="px-4 py-2">{tr("Analysis")}</th><th className="px-4 py-2 text-right">{tr("Times")}</th><th className="px-4 py-2 text-right">{tr("Total")}</th></tr>
                  </thead>
                  <tbody>
                    {rep.byProduct.map((p) => (
                      <tr key={p.id} className="border-t border-line">
                        <td className="px-4 py-2 font-semibold">{tr(p.product)}</td>
                        <td className="px-4 py-2">{tr(fmt(p.analysis.n))}-{tr(fmt(p.analysis.p))}-{tr(fmt(p.analysis.k))}</td>
                        <td className="px-4 py-2 text-right">{p.applications}</td>
                        <td className="px-4 py-2 text-right font-semibold">{tr(fmt(p.total))} {tr(p.unit)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
      </div>
    </div>
  );
}
