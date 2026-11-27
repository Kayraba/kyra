import { getT } from "@/i18n/server";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { loadFarm } from "@/server/page";
import { getSale } from "@/server/finance";
import { AppError } from "@/server/errors";
import { can } from "@/domain/permissions";
import { CancelSale, PaymentForm } from "@/components/MoneyForms";
import { PrintButton } from "@/components/PrintButton";

export async function generateMetadata(): Promise<Metadata> {
  const tr = await getT();
  return { title: tr("Sale") };
}

export default async function Sale({ params }: { params: Promise<{ farmId: string; saleId: string }> }) {
  const tr = await getT();
  const { farmId, saleId } = await params;
  const { user, db, role, farm } = await loadFarm(farmId);
  if (!can(role, "finance.view")) notFound();
  const d = await getSale(db, user.id, farmId, saleId).catch((e) => {
    if (e instanceof AppError && e.code === "not_found") notFound();
    throw e;
  });
  const s = d.sale;
  const m = (x: number) => tr.money(x, s.currency);
  const owed = s.total_minor - s.paid_minor;
  return (
    <div className="max-w-3xl">
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-2">
        <Link href={`/farms/${farmId}/money`} className="text-sm text-forest-700 hover:underline">{tr("← Sales & costs")}</Link>
        <div className="flex gap-2"><PrintButton />{can(role, "finance.edit") && s.status === "open" && <CancelSale farmId={farmId} saleId={s.id} />}</div>
      </div>
      <article className="card p-8">
        <header className="flex flex-wrap justify-between gap-4 border-b border-line pb-5">
          <div>
            <p className="font-display text-2xl font-semibold text-forest-900">{tr(farm.name)}</p>
            {farm.location && <p className="text-sm text-muted">{tr(farm.location)}</p>}
          </div>
          <div className="text-right text-sm">
            <p className="font-display text-xl font-semibold">{tr("Sale receipt #")}{s.number}</p>
            <p>{tr.date(s.sold_on)}</p>
            {s.status === "cancelled" ? <p className="chip chip-danger mt-1">{tr("Cancelled")}</p> : owed === 0 ? <p className="chip mt-1">{tr("Paid in full")}</p> : null}
          </div>
        </header>
        {s.customer_name && <p className="mt-4 text-sm"><span className="text-muted">{tr("Customer:")}</span> <strong>{tr(s.customer_name)}</strong>{s.customer_contact ? ` · ${s.customer_contact}` : ""}</p>}
        <table className="mt-5 w-full text-sm">
          <thead className="border-b border-line text-left text-xs uppercase tracking-wide text-muted"><tr><th className="py-2">{tr("Item")}</th><th className="py-2 text-right">{tr("Qty")}</th><th className="py-2 text-right">{tr("Price")}</th><th className="py-2 text-right">{tr("Total")}</th></tr></thead>
          <tbody>
            {d.lines.map((l, i) => (
              <tr key={i} className="border-b border-line/60">
                <td className="py-2">{tr(l.description)}</td>
                <td className="py-2 text-right">{l.quantity} {tr(l.unit)}</td>
                <td className="py-2 text-right">{tr(m(l.unit_price_minor))}</td>
                <td className="py-2 text-right font-semibold">{tr(m(l.line_total_minor))}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr><td colSpan={3} className="pt-3 text-right">{tr("Total")}</td><td className="pt-3 text-right text-lg font-semibold">{tr(m(s.total_minor))}</td></tr>
            <tr><td colSpan={3} className="text-right text-muted">{tr("Paid")}</td><td className="text-right">{tr(m(s.paid_minor))}</td></tr>
            <tr><td colSpan={3} className="text-right font-semibold">{tr("Still owed")}</td><td className={`text-right font-semibold ${owed > 0 ? "text-clay" : ""}`}>{tr(m(owed))}</td></tr>
          </tfoot>
        </table>
        {s.notes && <p className="mt-5 whitespace-pre-line text-sm text-muted">{tr(s.notes)}</p>}
        <p className="mt-8 text-xs text-muted">{tr("Receipt for your records. Not a tax invoice.")}</p>
      </article>
      {can(role, "finance.edit") && s.status === "open" && owed > 0 && <div className="no-print card mt-4 p-5"><PaymentForm farmId={farmId} saleId={s.id} currency={s.currency} /></div>}
    </div>
  );
}
