import { getT } from "@/i18n/server";
import type { Metadata } from "next";
import Link from "next/link";
import { FileText, Printer } from "lucide-react";
import { loadFarm } from "@/server/page";
import { listPosters } from "@/server/posters";
import { EmptyState, Hint, PageHeader } from "@/components/ui";
import { PosterUpload } from "@/components/Posters";
import { can } from "@/domain/permissions";

export async function generateMetadata(): Promise<Metadata> {
  const tr = await getT();
  return { title: tr("Posters & print") };
}

const size = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export default async function Posters({ params }: { params: Promise<{ farmId: string }> }) {
  const tr = await getT();
  const { farmId } = await params;
  const { user, db, role } = await loadFarm(farmId);
  const posters = await listPosters(db, user.id, farmId);
  const edit = can(role, "records.edit");
  return (
    <div>
      <PageHeader title={tr("Posters & print")} description={tr("Keep the farm's posters and flyers in one place, ready for anyone on the team to print, download or share.")} />
      <div className={`grid gap-8 ${edit ? "xl:grid-cols-[1fr_380px]" : ""}`}>
        <section aria-labelledby="posters-h">
          <h2 id="posters-h" className="section-title mb-3">{tr("Your posters")}{posters.length ? ` · ${posters.length}` : ""}</h2>
          {posters.length === 0 ? (
            <EmptyState title={tr("No posters yet")}>{edit ? tr("Add a PDF or a picture of your poster with the form. Everyone on the farm can then print it on A4, A3 or other paper.") : tr("The owner or a manager can add the farm's posters here.")}</EmptyState>
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {posters.map((p) => (
                <li key={p.id}>
                  <Link href={`/farms/${farmId}/posters/${p.id}`} className="card group flex h-full flex-col overflow-hidden p-0 transition-shadow hover:shadow-md">
                    <div className="flex aspect-[3/4] items-center justify-center overflow-hidden bg-[#eef1ea]">
                      {p.mime === "application/pdf" ? (
                        <div className="flex flex-col items-center gap-2 text-forest-700">
                          <FileText aria-hidden="true" className="h-14 w-14" strokeWidth={1.4} />
                          <span className="chip">PDF</span>
                        </div>
                      ) : (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={`/farms/${farmId}/posters/${p.id}/file`} alt="" loading="lazy" className="h-full w-full object-cover transition-transform group-hover:scale-[1.02]" />
                      )}
                    </div>
                    <div className="flex flex-1 flex-col gap-3 p-4">
                      <div className="min-w-0">
                        <p className="line-clamp-2 font-semibold leading-snug text-forest-900">{tr(p.title)}</p>
                        <p className="mt-0.5 text-xs text-muted">{p.mime === "application/pdf" ? "PDF" : tr("Picture")} · {p.paper} · {size(p.size)} · {tr.date(p.created_at.slice(0, 10))}</p>
                      </div>
                      <span className="btn btn-secondary btn-sm mt-auto w-full"><Printer aria-hidden="true" className="h-4 w-4" />{" "}{tr("Print")}</span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        {edit && (
          <aside aria-labelledby="add-poster-h" className="space-y-3">
            <div className="card p-5">
              <h2 id="add-poster-h" className="section-title mb-3">{tr("Add a poster")}</h2>
              <PosterUpload farmId={farmId} />
            </div>
            <Hint>{tr("Posters are only visible to people on this farm. To give one to customers or a print shop, download or share the file.")}</Hint>
          </aside>
        )}
      </div>
    </div>
  );
}
