import { getT } from "@/i18n/server";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { loadFarm } from "@/server/page";
import { EXPENSE_CATEGORIES, financeSummary, listCustomers, listExpenses, listSales } from "@/server/finance";
import { farmOptions } from "@/server/options";
import { can } from "@/domain/permissions";
import { isIsoDate, todayIn } from "@/domain/dates";
import { cropLabel } from "@/domain/crops";
import { Hint, PageHeader } from "@/components/ui";
import { CustomerForm, DeleteExpense, ExpenseForm, SaleForm } from "@/components/MoneyForms";

export async function generateMetadata(): Promise<Metadata> {
  const tr = await getT();
  return { title: tr("Sales & costs") };
}

export default async function Money({ params, searchParams }: { params: Promise<{ farmId: string }>; searchParams: Promise<{ from?: string; to?: string; tab?: string }> }) {
  const tr = await getT();
  const { farmId } = await params;
  const sp = await searchParams;
  const { user, db, role, farm } = await loadFarm(farmId);
  if (!can(role, "finance.view")) notFound();
  const today = todayIn(farm.timezone);
  const from = sp.from && isIsoDate(sp.from) ? sp.from : `${today.slice(0, 4)}-01-01`;
  const to = sp.to && isIsoDate(sp.to) ? sp.to : `${today.slice(0, 4)}-12-31`;
  const tab = sp.tab === "costs" || sp.tab === "customers" ? sp.tab : "sales";
  const [sum, sales, expenses, customers, opts] = await Promise.all([
    financeSummary(db, user.id, farmId, from, to),
    listSales(db, user.id, farmId, from, to),
    listExpenses(db, user.id, farmId, from, to),
    listCustomers(db, user.id, farmId),
    farmOptions(db, farmId),
  ]);
  const edit = can(role, "finance.edit");
  const cur = farm.currency;
  const m = (x: number) => tr.money(x, cur);
  const q = (t: string) => `?from=${from}&to=${to}&tab=${t}`;
  const tiles = [
    ["Sales", sum.revenue, "All sales in the period that aren't cancelled."],
    ["Received", sum.collected, "Money actually paid to you."],
    ["Still owed", sum.outstanding, "Sales not yet fully paid."],
    ["Costs", sum.expenses, "All recorded costs in the period."],
    ["Sales minus costs", sum.net, "Before tax. Only as complete as the costs you've recorded."],
  ] as const;
  return (
    <div>
      <PageHeader
        title={tr("Sales & costs")}
        guide="money"
        description={tr("Money in and out, in {0}.", [cur])}
        actions={<a className="btn btn-secondary" href={`/farms/${farmId}/reports/export?type=${tab === "costs" ? "costs" : "sales"}&from=${from}&to=${to}`}>{tr("Download CSV")}</a>}
      />
      <form method="get" className="mb-5 flex flex-wrap items-end gap-3">
        <input type="hidden" name="tab" value={tab} />
        <div><label className="label" htmlFor="from">{tr("From")}</label><input id="from" name="from" type="date" className="input" defaultValue={from} /></div>
        <div><label className="label" htmlFor="to">{tr("To")}</label><input id="to" name="to" type="date" className="input" defaultValue={to} /></div>
        <button className="btn btn-secondary" type="submit">{tr("Show")}</button>
      </form>
      <dl className="mb-6 grid gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {tiles.map(([label, v, help]) => (
          <div key={label} className="card p-4" title={tr(help)}>
            <dt className="text-xs font-semibold uppercase tracking-wide text-muted">{tr(label)}</dt>
            <dd className={`mt-1 font-display text-2xl font-semibold ${v < 0 ? "text-red-700" : "text-forest-900"}`}>{tr(m(v))}</dd>
          </div>
        ))}
      </dl>
      {sum.otherCurrencyRecords > 0 && <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">{sum.otherCurrencyRecords}{" "}{tr("record(s) are in a different currency (the farm currency was changed) and are not included in these totals.")}</p>}

      <section className="mb-8">
        <h2 className="mb-3 font-display text-xl font-semibold text-forest-900">{tr("By crop")}</h2>
        {sum.byCrop.length === 0 ? <p className="card p-5 text-sm text-muted">{tr("Nothing recorded in this period yet.")}</p> : (
          <div className="card overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-paper text-left text-xs uppercase tracking-wide text-muted"><tr><th className="px-4 py-2">{tr("Crop")}</th><th className="px-4 py-2 text-right">{tr("Sales")}</th><th className="px-4 py-2 text-right">{tr("Costs linked to it")}</th><th className="px-4 py-2 text-right">{tr("Margin")}</th></tr></thead>
              <tbody>
                {sum.byCrop.map((c) => (
                  <tr key={c.cropId ?? "none"} className="border-t border-line">
                    <td className="px-4 py-2">{tr(c.label)}</td>
                    <td className="px-4 py-2 text-right">{tr(m(c.revenue))}</td>
                    <td className="px-4 py-2 text-right">{tr(m(c.costs))}</td>
                    <td className={`px-4 py-2 text-right font-semibold ${c.cropId && c.margin < 0 ? "text-red-700" : ""}`}>{c.cropId ? tr(m(c.margin)) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Hint className="mt-2">{tr("Margin = sales of the crop minus costs you linked to that crop or one of its batches. Shared costs (fuel, labour for the whole farm…) stay in “Not linked to a crop”.")}</Hint>
      </section>

      <nav className="mb-4 flex gap-2" aria-label={tr("Sales and costs sections")}>
        {(["sales", "costs", "customers"] as const).map((t) => (
          <Link key={t} href={q(t)} className={`btn btn-sm ${tab === t ? "btn-primary" : "btn-secondary"}`} aria-current={tab === t ? "page" : undefined}>
            {t === "sales" ? tr("Sales ({0})", [sales.length]) : t === "costs" ? tr("Costs ({0})", [expenses.length]) : tr("Customers ({0})", [customers.length])}
          </Link>
        ))}
      </nav>

      <div className="grid gap-8 xl:grid-cols-[1fr_460px]">
        <section>
          {tab === "sales" &&
            (sales.length === 0 ? <p className="card p-5 text-sm text-muted">{tr("No sales in this period.")}</p> : (
              <ul className="space-y-2">
                {sales.map((s) => (
                  <li key={s.id}>
                    <Link href={`/farms/${farmId}/money/sales/${s.id}`} className={`card flex flex-wrap items-center justify-between gap-3 p-4 hover:border-forest-200 ${s.status === "cancelled" ? "opacity-60" : ""}`}>
                      <div className="min-w-0">
                        <p className="font-semibold">#{s.number} · {tr.date(s.sold_on)}{s.customer_name ? ` · ${s.customer_name}` : ""}</p>
                        <p className="truncate text-sm text-muted">{tr(s.lines)}</p>
                      </div>
                      <div className="text-right">
                        <p className="font-semibold">{tr.money(s.total_minor, s.currency)}</p>
                        <p className="text-xs">
                          {s.status === "cancelled" ? <span className="chip chip-muted">{tr("Cancelled")}</span> : s.paid_minor >= s.total_minor ? <span className="chip">{tr("Paid")}</span> : <span className="chip chip-warn">{tr("Owes")}{" "}{tr.money(s.total_minor - s.paid_minor, s.currency)}</span>}
                        </p>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            ))}
          {tab === "costs" &&
            (expenses.length === 0 ? <p className="card p-5 text-sm text-muted">{tr("No costs in this period.")}</p> : (
              <div className="card overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-paper text-left text-xs uppercase tracking-wide text-muted"><tr><th className="px-3 py-2">{tr("Date")}</th><th className="px-3 py-2">{tr("Category")}</th><th className="px-3 py-2">{tr("What")}</th><th className="px-3 py-2">{tr("For")}</th><th className="px-3 py-2 text-right">{tr("Amount")}</th>{edit && <th className="px-3 py-2"><span className="sr-only">{tr("Delete")}</span></th>}</tr></thead>
                  <tbody>
                    {expenses.map((e) => (
                      <tr key={e.id} className="border-t border-line">
                        <td className="px-3 py-2 whitespace-nowrap">{tr.date(e.spent_on)}</td>
                        <td className="px-3 py-2">{tr(e.category)}</td>
                        <td className="px-3 py-2">{tr(e.description)}{e.supplier ? <span className="text-muted"> · {tr(e.supplier)}</span> : null}</td>
                        <td className="px-3 py-2 text-muted">{e.batch_code ? tr("Batch {0}", [e.batch_code]) : e.crop_name ? tr(cropLabel({ name: e.crop_name, variety: e.crop_variety })) : e.block_name ?? tr("Whole farm")}</td>
                        <td className="px-3 py-2 text-right font-semibold whitespace-nowrap">{tr.money(e.amount_minor, e.currency)}</td>
                        {edit && <td className="px-1 py-2"><DeleteExpense farmId={farmId} id={e.id} /></td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
          {tab === "customers" &&
            (customers.length === 0 ? <p className="card p-5 text-sm text-muted">{tr("No customers yet.")}</p> : (
              <ul className="space-y-2">
                {customers.map((c) => (
                  <li key={c.id} className="card flex justify-between gap-3 p-4 text-sm">
                    <span><span className="font-semibold">{tr(c.name)}</span>{c.contact && <span className="text-muted"> · {tr(c.contact)}</span>}</span>
                    <span>{c.outstanding_minor > 0 ? <span className="chip chip-warn">{tr("Owes")}{" "}{tr(m(c.outstanding_minor))}</span> : <span className="text-muted">{c.sales}{" "}{tr("sale(s)")}</span>}</span>
                  </li>
                ))}
              </ul>
            ))}
        </section>
        {edit && (
          <aside>
            <div className="card p-5 xl:sticky xl:top-8">
              {tab === "sales" && (<><h2 className="mb-3 font-display text-xl font-semibold text-forest-900">{tr("Record a sale")}</h2><SaleForm farmId={farmId} currency={cur} today={today} customers={customers.map((c) => ({ id: c.id, label: c.name }))} crops={opts.crops} batches={opts.batches} /></>)}
              {tab === "costs" && (<><h2 className="mb-3 font-display text-xl font-semibold text-forest-900">{tr("Record a cost")}</h2><ExpenseForm farmId={farmId} currency={cur} today={today} categories={EXPENSE_CATEGORIES} crops={opts.crops} batches={opts.batches} blocks={opts.blocks} /></>)}
              {tab === "customers" && (<><h2 className="mb-3 font-display text-xl font-semibold text-forest-900">{tr("Add a customer")}</h2><CustomerForm farmId={farmId} /></>)}
            </div>
          </aside>
        )}
      </div>
      <Hint className="mt-8">{tr("Kyra keeps simple sales and cost records. It is not accounting or tax software, and the receipts it prints are not official invoices.")}</Hint>
    </div>
  );
}
