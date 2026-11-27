import { getT } from "@/i18n/server";
import type { Metadata } from "next";
import Link from "next/link";
import { loadFarm } from "@/server/page";
import { seedOrder } from "@/server/season";
import { seedInventory } from "@/server/seeds";
import { farmOptions } from "@/server/options";
import { EmptyState, Hint, PageHeader } from "@/components/ui";
import { SeedStatus } from "@/components/SeedStatus";
import { AdjustStock, SeedLotForm } from "@/components/SeedForms";
import { CropArt } from "@/components/CropArt";
import { can } from "@/domain/permissions";
import type { ArtKind } from "@/domain/library";

export async function generateMetadata(): Promise<Metadata> {
  const tr = await getT();
  return { title: tr("Seeds") };
}

const STATE: Record<string, { label: string; cls: string }> = {
  ok: { label: "In stock", cls: "chip" },
  expiring: { label: "Expiring soon", cls: "chip chip-warn" },
  expired: { label: "Expired", cls: "chip chip-danger" },
  empty: { label: "Used up", cls: "chip chip-muted" },
};
const MOVE: Record<string, string> = { purchase: "Seeds received", seeding: "Seeding", adjustment: "Adjustment" };

export default async function Seeds({ params, searchParams }: { params: Promise<{ farmId: string }>; searchParams: Promise<{ show?: string }> }) {
  const tr = await getT();
  const n = (v: number) => v.toLocaleString(tr.intl, { maximumFractionDigits: 2 });
  const { farmId } = await params;
  const { show } = await searchParams;
  const { user, db, role } = await loadFarm(farmId);
  const rows = await seedOrder(db, user.id, farmId);
  const inv = await seedInventory(db, user.id, farmId);
  const opts = await farmOptions(db, farmId);
  const edit = can(role, "records.edit");
  const filter = show === "expiring" || show === "organic" ? show : "all";
  const lots = inv.lots.filter((l) => (filter === "expiring" ? l.state === "expiring" || (l.state === "expired" && l.balance > 0) : filter === "organic" ? l.organic : true));
  const stockByCrop = new Map<string, number>();
  for (const l of inv.lots) if (l.unit === "seeds" && l.state !== "expired") stockByCrop.set(l.crop_id, (stockByCrop.get(l.crop_id) ?? 0) + l.balance);
  const tab = (key: string, label: string) => (
    <Link href={`/farms/${farmId}/seeds${key === "all" ? "" : `?show=${key}`}`} className={`btn btn-sm ${filter === key ? "btn-primary" : "btn-secondary"}`} aria-current={filter === key ? "page" : undefined}>{tr(label)}</Link>
  );
  return (
    <div>
      <PageHeader title={tr("Seeds")} guide="seeds" description={tr("What you have in stock, lot by lot, and what to buy for the plan.")} />

      <div className="grid gap-8 xl:grid-cols-[1fr_400px]">
        <section aria-labelledby="inv-h">
          <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 id="inv-h" className="section-title">{tr("Seed inventory")}</h2>
              <p className="text-sm text-muted">{inv.cultivars}{" "}{tr("crop")}{inv.cultivars === 1 ? "" : "s"} · {inv.lots.length}{" "}{tr("lot")}{inv.lots.length === 1 ? "" : "s"}{inv.expiring ? tr(" · {0} expiring soon", [inv.expiring]) : ""}{inv.expired ? tr(" · {0} expired with stock left", [inv.expired]) : ""}</p>
            </div>
            <nav className="flex flex-wrap gap-2" aria-label={tr("Lot filters")}>{tab("all", "All")}{tab("expiring", "Expiring")}{tab("organic", "Organic")}</nav>
          </div>
          {inv.lots.length === 0 ? (
            <EmptyState title={tr("No seed lots yet")}>{edit ? tr("Add each packet or bag you have with the form. When a batch's sowing task is ticked off, its seeds come out of the lot automatically.") : tr("The owner or a manager can add the farm's seed lots here.")}</EmptyState>
          ) : lots.length === 0 ? (
            <EmptyState title={tr("No lots match this filter")}>{tr("Choose “All” to see every lot.")}</EmptyState>
          ) : (
            <ul className="space-y-3 stagger">
              {lots.map((l) => {
                const name = [l.supplier, l.lot_number ? `#${l.lot_number}` : null].filter(Boolean).join(" · ") || "Lot without a supplier";
                return (
                  <li key={l.id} className="card overflow-hidden">
                    <details className="group">
                      <summary className="flex cursor-pointer list-none items-center gap-3 p-4">
                        <span className="flex h-11 w-11 flex-none items-center justify-center rounded-xl bg-paper"><CropArt kind={l.art as ArtKind | null} stage={l.art ? 5 : 0} size={34} title="" /></span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold text-ink">{tr(l.crop)}</span>
                          <span className="block truncate text-xs text-muted">{tr(name)}{l.expires_on ? tr(" · expires {0}", [tr.date(l.expires_on)]) : ""}</span>
                        </span>
                        <span className="hidden flex-wrap justify-end gap-1 sm:flex">
                          {l.organic && <span className="chip">{tr("Organic")}</span>}
                          {l.treated && <span className="chip chip-muted">{tr("Treated")}</span>}
                          {l.pelleted && <span className="chip chip-muted">{tr("Pelleted")}</span>}
                        </span>
                        <span className="flex-none text-right">
                          <span className="block font-display text-lg font-semibold leading-tight text-ink tabular">{tr(n(l.balance))}</span>
                          <span className="block text-[0.7rem] text-muted">{l.unit === "g" ? tr("grams") : tr("seeds")}</span>
                        </span>
                        <span className={`${STATE[l.state]!.cls} flex-none`}>{tr(STATE[l.state]!.label)}</span>
                      </summary>
                      <div className="border-t border-line bg-white p-4">
                        <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-4">
                          <div><dt className="text-xs text-muted">{tr("Supplier")}</dt><dd>{l.supplier ?? "—"}</dd></div>
                          <div><dt className="text-xs text-muted">{tr("Lot number")}</dt><dd>{l.lot_number ?? "—"}</dd></div>
                          <div><dt className="text-xs text-muted">{tr("Purchased")}</dt><dd>{l.purchased_on ? tr.date(l.purchased_on) : "—"}</dd></div>
                          <div><dt className="text-xs text-muted">{tr("Expires")}</dt><dd>{l.expires_on ? tr.date(l.expires_on) : "—"}</dd></div>
                        </dl>
                        {l.notes && <p className="mt-3 whitespace-pre-line rounded-lg bg-paper px-3 py-2 text-sm">{tr(l.notes)}</p>}
                        <h3 className="mb-1 mt-4 text-xs font-semibold uppercase tracking-wide text-muted">{l.movements.length}{" "}{tr("movement")}{l.movements.length === 1 ? "" : "s"}{" "}{tr("· balance")}{" "}{tr(n(l.balance))} {tr(l.unit)}</h3>
                        {l.movements.length > 0 && (
                          <div className="overflow-x-auto">
                            <table className="w-full text-sm">
                              <thead className="text-left text-xs text-muted"><tr><th className="py-1 pr-3 font-medium">{tr("Date")}</th><th className="py-1 pr-3 font-medium">{tr("Movement")}</th><th className="py-1 pr-3 text-right font-medium">{tr("Change")}</th><th className="py-1 text-right font-medium">{tr("Balance")}</th></tr></thead>
                              <tbody>
                                {l.movements.slice(0, 12).map((m) => (
                                  <tr key={m.id} className="border-t border-line">
                                    <td className="py-1.5 pr-3 whitespace-nowrap">{tr.date(m.moved_on)}</td>
                                    <td className="py-1.5 pr-3">
                                      {m.auto ? tr("Auto seeding") : tr(MOVE[m.kind])}
                                      {m.batch_code && m.planting_id && <> · <Link className="font-medium text-forest-700 hover:underline" href={`/farms/${farmId}/batches/${m.planting_id}`}>{m.batch_code}</Link></>}
                                      {m.note && !m.auto && <span className="text-muted"> · {tr(m.note)}</span>}
                                    </td>
                                    <td className={`py-1.5 pr-3 text-right font-semibold tabular ${m.change < 0 ? "text-clay" : "text-forest-700"}`}>{m.change > 0 ? "+" : "−"}{tr(n(Math.abs(m.change)))}</td>
                                    <td className="py-1.5 text-right tabular">{tr(n(m.balance))}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                            {l.movements.length > 12 && <p className="mt-1 text-xs text-muted">{tr("Showing the latest 12 of")}{" "}{l.movements.length}.</p>}
                          </div>
                        )}
                        {edit && <div className="mt-4"><AdjustStock farmId={farmId} lotId={l.id} unit={l.unit} today={inv.today} label={`${tr(l.crop)} ${name}`} /></div>}
                      </div>
                    </details>
                  </li>
                );
              })}
            </ul>
          )}
          <Hint className="mt-3">{tr("Ticking off a batch's “sow” task takes its seeds (plants ÷ germination rate) from the lot that expires first; reopening the task puts them back. Lots counted in grams are only changed by hand.")}</Hint>
        </section>

        {edit && (
          <aside>
            <div className="card p-5 xl:sticky xl:top-8">
              <h2 className="mb-1 font-display text-xl font-semibold text-forest-900">{tr("Add a seed lot")}</h2>
              <Hint className="mb-4">{tr("One lot per packet or bag, so each keeps its own expiry date and history.")}</Hint>
              {opts.crops.length === 0 ? <p className="text-sm text-muted">{tr("Add a crop first — from the library or in the Workbook.")}</p> : <SeedLotForm farmId={farmId} crops={opts.crops} today={inv.today} />}
            </div>
          </aside>
        )}
      </div>

      <section className="mt-10 max-w-5xl" aria-labelledby="order-h">
        <h2 id="order-h" className="section-title mb-3">{tr("Seed order")}</h2>
        {rows.length === 0 ? (
          <EmptyState title={tr("No planned batches")}>{tr("Plan plantings on the")}{" "}<Link className="font-semibold text-forest-700 underline" href={`/farms/${farmId}/season`}>{tr("Season plan")}</Link>{" "}{tr("page, or add batches with status “planned” in the Workbook.")}</EmptyState>
        ) : (
          <div className="card overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-paper text-left text-xs uppercase tracking-wide text-muted">
                <tr><th className="px-4 py-2">{tr("Crop")}</th><th className="px-4 py-2">{tr("First sowing")}</th><th className="px-4 py-2 text-right">{tr("Batches")}</th><th className="px-4 py-2 text-right">{tr("Plants")}</th><th className="px-4 py-2 text-right">{tr("Germination")}</th><th className="px-4 py-2 text-right">{tr("Seeds needed")}</th><th className="px-4 py-2 text-right">{tr("In stock")}</th><th className="px-4 py-2 text-right">{tr("Seeds to buy")}</th><th className="px-4 py-2">{tr("Status")}</th></tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const stock = stockByCrop.get(r.crop_id) ?? 0;
                  return (
                    <tr key={r.crop_id} className="border-t border-line">
                      <td className="px-4 py-2 font-medium">{tr(r.label)}</td>
                      <td className="px-4 py-2">{tr.date(r.first_sowing)}</td>
                      <td className="px-4 py-2 text-right">{r.batches}{r.missing ? <span className="block text-xs text-clay">{r.missing}{" "}{tr("without a plant count")}</span> : null}</td>
                      <td className="px-4 py-2 text-right">{r.plants ? r.plants.toLocaleString(tr.intl) : "—"}</td>
                      <td className="px-4 py-2 text-right">{r.germination_pct ? `${r.germination_pct}%` : tr("80% (assumed)")}</td>
                      <td className="px-4 py-2 text-right">{r.seeds ? r.seeds.toLocaleString(tr.intl) : "—"}</td>
                      <td className="px-4 py-2 text-right">{stock ? tr(n(stock)) : "—"}</td>
                      <td className="px-4 py-2 text-right font-semibold">{r.seeds ? Math.max(0, r.seeds - Math.floor(stock)).toLocaleString(tr.intl) : "—"}</td>
                      <td className="px-4 py-2"><SeedStatus farmId={farmId} cropId={r.crop_id} status={r.seed_status} label={tr(r.label)} canEdit={edit} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <Hint className="mt-3">{tr("Seeds needed = plants ÷ germination rate × 1.15, rounded up. Seeds to buy = seeds needed − unexpired stock counted in seeds. Set each crop's germination % in the Workbook (Crops sheet) from your seed packet. Batches without a plant count aren't included — add a quantity to them.")}</Hint>
      </section>
    </div>
  );
}
