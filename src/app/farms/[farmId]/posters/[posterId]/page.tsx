import { getT } from "@/i18n/server";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { loadFarm } from "@/server/page";
import { getPoster } from "@/server/posters";
import { AppError } from "@/server/errors";
import { PageHeader } from "@/components/ui";
import { PosterEdit, PosterPrint } from "@/components/Posters";
import { can } from "@/domain/permissions";

export async function generateMetadata(): Promise<Metadata> {
  const tr = await getT();
  return { title: tr("Print poster") };
}

export default async function PosterPage({ params }: { params: Promise<{ farmId: string; posterId: string }> }) {
  const tr = await getT();
  const { farmId, posterId } = await params;
  const { user, db, role } = await loadFarm(farmId);
  const p = await getPoster(db, user.id, farmId, posterId).catch((e) => {
    if (e instanceof AppError && e.code === "not_found") notFound();
    throw e;
  });
  return (
    <div>
      <Link href={`/farms/${farmId}/posters`} className="no-print mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-forest-700">
        <ArrowLeft aria-hidden="true" className="h-4 w-4" />{tr("All posters")}
      </Link>
      <PageHeader title={tr(p.title)} description={`${p.mime === "application/pdf" ? "PDF" : tr("Picture")} · ${tr("designed for {0}", [p.paper])}${p.by ? tr(" · added by {0}", [p.by]) : ""} · ${tr.date(p.created_at.slice(0, 10))}`} />
      <PosterPrint farmId={farmId} posterId={p.id} title={p.title} mime={p.mime} paper={p.paper} />
      {can(role, "records.edit") && (
        <details className="no-print card mt-6 max-w-md p-5">
          <summary className="cursor-pointer font-semibold text-forest-900">{tr("Edit or remove")}</summary>
          <div className="mt-4"><PosterEdit farmId={farmId} posterId={p.id} title={p.title} paper={p.paper} /></div>
        </details>
      )}
    </div>
  );
}
