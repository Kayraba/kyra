import { getT } from "@/i18n/server";
import type { Metadata } from "next";
import Link from "next/link";
import { loadFarm } from "@/server/page";
import { fertiliserNeeds, listFertilisers } from "@/server/fertiliser";
import { can } from "@/domain/permissions";
import { FORM_LABEL, fmt } from "@/domain/fertiliser";
import { EmptyState, Hint, PageHeader } from "@/components/ui";
import { ProductForm, RemoveProductButton, RestoreProductButton } from "@/components/FertiliserForms";

export async function generateMetadata(): Promise<Metadata> {
  const tr = await getT();
  return { title: tr("Fertiliser products") };
}

export default async function FertiliserProducts({ params, searchParams }: { params: Promise<{ farmId: string }>; searchParams: Promise<{ edit?: string }> }) {
  const tr = await getT();
  const { farmId } = await params;
  const { edit } = await searchParams;
  const { user, db, role } = await loadFarm(farmId);
  const [all, needs] = await Promise.all([listFertilisers(db, user.id, farmId, true), fertiliserNeeds(db, user.id, farmId, 90)]);
  const canEdit = can(role, "records.edit");
  const products = all.filter((f) => !f.archived);
  const archived = all.filter((f) => f.archived);
  const editing = canEdit ? products.find((f) => f.id === edit) : undefined;
  const base = `/farms/${farmId}`;
  return (
    <div>
      <Link href={`${base}/fertiliser`} className="mb-3 inline-block text-sm text-forest-700 hover:underline">{tr("← Fertiliser applications")}</Link>
      <PageHeader
        title={tr("Fertiliser products")}
        guide="fertiliser"
        description={tr("The fertilisers this farm uses, with the analysis on the label.")}
      />
      <p className="-mt-3 mb-6 text-sm">
        <Link className="font-medium text-forest-700 underline underline-offset-2 hover:text-forest-900" href="/guide#aquaponics">{tr("How to make and use aquaponic feed")}</Link>
      </p>
      <div className="grid gap-8 xl:grid-cols-[1fr_420px]">
        <div className="min-w-0 space-y-8">
          <section>
            {products.length === 0 ? (
              <EmptyState title={tr("No products yet")}>
                {canEdit ? tr("Add each fertiliser you use with the form on this page: its name and the three numbers on the bag (N, P₂O₅, K₂O).") : tr("The owner or manager adds the products the farm uses.")}
              </EmptyState>
            ) : (
              <ul className="card divide-y divide-line text-sm">
                {products.map((f) => (
                  <li key={f.id} className={`flex flex-wrap items-start gap-x-4 gap-y-2 px-4 py-3 ${editing?.id === f.id ? "bg-forest-50" : ""}`}>
                    <div className="min-w-0 flex-1 basis-56">
                      <p className="font-semibold">{tr(f.name)}</p>
                      <p className="text-muted">
                        {tr(FORM_LABEL[f.form]).replace(/ \(.*\)$/, "")} · {f.unit === "L" ? tr("by volume{0}", [f.density_kg_l ? tr(" · {0} kg per litre", [fmt(f.density_kg_l)]) : tr(" · no density yet")]) : tr("by weight")}
                        {f.other_nutrients && <>{" "}{tr("· also")}{" "}{tr(f.other_nutrients)}</>}
                      </p>
                      {f.notes && <p className="whitespace-pre-line text-xs text-muted">{tr(f.notes)}</p>}
                    </div>
                    <div className="flex-none">
                      <p className="font-display text-lg font-semibold leading-tight text-forest-900">{tr(fmt(f.n_pct))}-{tr(fmt(f.p_pct))}-{tr(fmt(f.k_pct))}</p>
                      <p className="text-xs text-muted">N-P₂O₅-K₂O %</p>
                    </div>
                    <div className="w-28 flex-none text-right text-xs text-muted">
                      <p>{tr("used {0} time{1}", [f.uses, f.uses === 1 ? "" : "s"])}</p>
                      {f.planned > 0 && <p>{tr("in {0} plan step{1}", [f.planned, f.planned === 1 ? "" : "s"])}</p>}
                    </div>
                    {canEdit && (
                      <div className="flex flex-none flex-wrap items-start gap-1">
                        <Link className="btn btn-secondary btn-sm" href={`${base}/fertiliser/products?edit=${f.id}#product-form`}>{tr("Edit")}<span className="sr-only"> {tr(f.name)}</span></Link>
                        <RemoveProductButton farmId={farmId} id={f.id} name={f.name} used={f.uses > 0} />
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {archived.length > 0 && (
              <details className="mt-3 text-sm">
                <summary className="cursor-pointer text-muted">{tr("Removed products (")}{archived.length}{tr(") — kept because past applications used them")}</summary>
                <ul className="card mt-2 divide-y divide-line">
                  {archived.map((f) => (
                    <li key={f.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-2">
                      <span>{tr(f.name)} <span className="text-muted">· {tr(fmt(f.n_pct))}-{tr(fmt(f.p_pct))}-{tr(fmt(f.k_pct))}{" "}{tr("· used {0} time{1}", [f.uses, f.uses === 1 ? "" : "s"])}</span></span>
                      {canEdit && <RestoreProductButton farmId={farmId} id={f.id} name={f.name} />}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </section>

          <section>
            <h2 className="mb-1 font-display text-2xl font-semibold text-forest-900">{tr("What your feeding plans call for")}</h2>
            <p className="mb-3 text-sm text-muted">{tr("The next")}{" "}{needs.days}{" "}{tr("days, to")}{" "}{tr.date(needs.until)}{tr(": your own rate on each feeding step × each batch's plants or area. Steps already recorded are left out.")}</p>
            {needs.rows.length === 0 ? (
              <div className="card p-5 text-sm text-muted">{tr("Nothing to add up yet. To get a buying list, open a crop under")}{" "}<Link className="font-medium text-forest-700 underline" href={`${base}/crops`}>{tr("Crops & library")}</Link>{" "}{tr("and put your product and your rate on its feeding steps.")}</div>
            ) : (
              <div className="card overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-paper text-left text-xs uppercase tracking-wide text-muted">
                    <tr><th className="px-4 py-2">{tr("Product")}</th><th className="px-4 py-2 text-right">{tr("Applications")}</th><th className="px-4 py-2 text-right">{tr("Needed")}</th><th className="px-4 py-2">{tr("First needed")}</th></tr>
                  </thead>
                  <tbody>
                    {needs.rows.map((n) => (
                      <tr key={n.id} className="border-t border-line align-top">
                        <td className="px-4 py-2 font-semibold">{tr(n.product)}</td>
                        <td className="px-4 py-2 text-right">{n.applications}</td>
                        <td className="px-4 py-2 text-right font-semibold">
                          {n.applications ? `${fmt(n.total, 2)} ${n.unit}` : "—"}
                          {n.missing > 0 && <span className="block text-xs font-normal text-clay">+ {n.missing}{" "}{tr("step")}{n.missing === 1 ? "" : "s"}{" "}{tr("without an amount (no rate, or the batch has no plants / area)")}</span>}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2">{tr.date(n.first)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <Hint className="mt-3">{tr("This is arithmetic on your own numbers, not advice. Rates should come from your soil test, your agronomist or the product label.")}</Hint>
          </section>
        </div>

        {canEdit && (
          <aside>
            <div id="product-form" className="card scroll-mt-20 p-5 xl:sticky xl:top-8">
              <h2 className="mb-4 font-display text-xl font-semibold text-forest-900">{editing ? tr("Edit {0}", [editing.name]) : tr("Add a product")}</h2>
              <ProductForm key={editing?.id ?? "new"} farmId={farmId} product={editing} />
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
