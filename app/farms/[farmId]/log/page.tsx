import { getT } from "@/i18n/server";
import { MapPin, Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { loadFarm } from "@/server/page";
import { listLogs } from "@/server/operations";
import { farmOptions } from "@/server/options";
import { can } from "@/domain/permissions";
import { todayIn } from "@/domain/dates";
import { EmptyState, Hint, PageHeader } from "@/components/ui";
import { LogForm } from "@/components/Forms";
import { ResolveButton } from "@/components/ResolveButton";
import { CropArt } from "@/components/CropArt";
import type { ArtKind } from "@/domain/library";

export async function generateMetadata(): Promise<Metadata> {
  const tr = await getT();
  return { title: tr("Field log") };
}

const KIND_LABEL: Record<string, string> = { observation: "Observation", watering: "Watering", feeding: "Feeding", spraying: "Spraying", problem: "Problem", question: "Question", other: "Other" };

export default async function Log({ params, searchParams }: { params: Promise<{ farmId: string }>; searchParams: Promise<{ q?: string; kind?: string; block?: string }> }) {
  const tr = await getT();
  const { farmId } = await params;
  const sp = await searchParams;
  const { user, db, role, farm } = await loadFarm(farmId);
  const filtered = !!(sp.q?.trim() || sp.kind || sp.block);
  const logs = await listLogs(db, user.id, farmId, { limit: 300, search: sp.q, kind: sp.kind, blockId: sp.block });
  const opts = await farmOptions(db, farmId);
  const today = todayIn(farm.timezone);
  return (
    <div>
      <PageHeader title={tr("Field log")} guide="log" description={tr("What people saw and did in the field — with a photo when it helps.")} />
      <div className="grid gap-8 xl:grid-cols-[1fr_420px]">
        <section>
          <form method="get" className="mb-4 flex flex-wrap items-end gap-2" role="search" aria-label={tr("Search the field log")}>
            <div className="relative min-w-[12rem] flex-1">
              <label className="sr-only" htmlFor="log-q">{tr("Search the log")}</label>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden="true" />
              <input id="log-q" name="q" defaultValue={sp.q ?? ""} className="input pl-9" placeholder={tr("Search notes, crops, batches, blocks…")} maxLength={80} />
            </div>
            <div>
              <label className="sr-only" htmlFor="log-kind">{tr("Show only this kind of note")}</label>
              <select id="log-kind" name="kind" className="select w-40" defaultValue={sp.kind ?? ""}>
                <option value="">{tr("All types")}</option>
                {Object.entries(KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{tr(v)}</option>)}
              </select>
            </div>
            <div>
              <label className="sr-only" htmlFor="log-block">{tr("Show only notes from this area")}</label>
              <select id="log-block" name="block" className="select w-40" defaultValue={sp.block ?? ""}>
                <option value="">{tr("All blocks")}</option>
                {opts.blocks.map((b) => <option key={b.id} value={b.id}>{tr(b.label)}</option>)}
              </select>
            </div>
            <button type="submit" className="btn btn-secondary">{tr("Filter")}</button>
            {filtered && <Link href={`/farms/${farmId}/log`} className="btn btn-ghost">{tr("Clear")}</Link>}
          </form>
          {logs.length === 0 ? (
            filtered ? <EmptyState title={tr("No notes match")}>{tr("Try another word, or clear the filters.")}</EmptyState> : <EmptyState title={tr("Nothing logged yet")}>{tr("Workers can note watering, problems they spot, or ask the owner a question.")}</EmptyState>
          ) : (
            <>
              {filtered && <p className="mb-3 text-sm text-muted" role="status">{logs.length}{" "}{tr("note")}{logs.length === 1 ? "" : "s"}{" "}{tr("found.")}</p>}
              <ul className="space-y-3">
                {logs.map((l) => (
                  <li key={l.id} className={`card overflow-hidden ${l.needs_owner && !l.resolved_at ? "border-l-4 border-l-wheat" : ""}`}>
                    <div className="flex gap-4 p-4">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className={`chip ${l.kind === "problem" ? "chip-danger" : l.kind === "question" ? "chip-warn" : "chip-muted"}`}>{tr(KIND_LABEL[l.kind] ?? l.kind)}</span>
                          <span className="text-muted">{tr.date(l.logged_on)} · {l.recorded_by_name ?? "—"}</span>
                          {l.needs_owner && (l.resolved_at ? <span className="chip">{tr("Answered")}</span> : <span className="chip chip-warn">{tr("Needs owner")}</span>)}
                        </div>
                        {l.title && <h3 className="mt-2 font-display text-[1.05rem] font-semibold leading-snug text-ink">{tr(l.title)}</h3>}
                        <p className={`whitespace-pre-line text-sm ${l.title ? "mt-1 text-forest-900" : "mt-2"}`}>{tr(l.note)}</p>
                        {(l.batch_code || l.block_name) && (
                          <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
                            {l.batch_code && l.planting_id && (
                              <Link className="chip hover:underline" href={`/farms/${farmId}/batches/${l.planting_id}`}>
                                {l.art && <CropArt kind={l.art as ArtKind} stage={4} size={14} title="" />}
                                {[l.crop_name && tr(l.crop_name), l.batch_code].filter(Boolean).join(" · ")}
                              </Link>
                            )}
                            {l.block_name && <span className="chip chip-muted"><MapPin className="h-3 w-3" aria-hidden="true" /> {tr(l.block_name)}</span>}
                          </div>
                        )}
                        {l.needs_owner && !l.resolved_at && can(role, "records.edit") && <ResolveButton farmId={farmId} logId={l.id} />}
                      </div>
                      {l.has_photo && (
                        <a href={`/farms/${farmId}/log/photo/${l.id}`} target="_blank" rel="noreferrer" className="block flex-none self-start overflow-hidden rounded-xl border border-line">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={`/farms/${farmId}/log/photo/${l.id}`} alt={tr("Photo for the note of {0}{1}", [tr.date(l.logged_on), l.title ? `: ${l.title}` : ""])} loading="lazy" className="h-24 w-24 object-cover sm:h-28 sm:w-28" />
                        </a>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
        {can(role, "logs.write") && (
          <aside>
            <div className="card p-5 xl:sticky xl:top-8">
              <h2 className="mb-1 font-display text-xl font-semibold text-forest-900">{tr("Add to the log")}</h2>
              <Hint className="mb-4">{tr("Choose “Question for the owner” when the crop guide says to ask before acting. A note about a batch is filed under its block too.")}</Hint>
              <LogForm farmId={farmId} today={today} batches={opts.batches} blocks={opts.blocks} />
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
