import { getT } from "@/i18n/server";
import { Check, ChevronRight, CircleHelp, ListChecks, Wheat } from "lucide-react";
import Link from "next/link";
import { loadFarm } from "@/server/page";
import { todaySummary } from "@/server/operations";
import { can } from "@/domain/permissions";
import { PageHeader, Stat } from "@/components/ui";
import { CropArt } from "@/components/CropArt";
import { TaskItem } from "@/components/TaskItem";
import { WeatherAlerts } from "@/components/WeatherAlerts";
import { getWeather } from "@/server/weather";
import { feedingDue, planText } from "@/server/cropbook";
import { Leaf } from "lucide-react";

export default async function Today({ params, searchParams }: { params: Promise<{ farmId: string }>; searchParams: Promise<{ new?: string }> }) {
  const tr = await getT();
  const { farmId } = await params;
  const { new: isNew } = await searchParams;
  const { user, db } = await loadFarm(farmId);
  const t = await todaySummary(db, user.id, farmId);
  const base = `/farms/${farmId}`;
  const editor = can(t.role, "records.edit");
  // Steps whose task is already in the list above aren't repeated under "Feeding this week".
  const shownAsTask = new Set(t.tasksDue.map((x) => x.source_key));
  const feedingAll = await feedingDue(db, user.id, farmId, 7);
  const feeding = feedingAll.filter((f) => !shownAsTask.has(f.key));
  const overdue = t.tasksDue.filter((x) => x.due_on && x.due_on < t.today).length;
  const weekday = new Date(`${t.today}T00:00:00Z`).toLocaleDateString(tr.intl, { weekday: "long", timeZone: "UTC" });
  const weather = await getWeather(db, user.id, farmId, { timeoutMs: 3000 }).catch(() => null);

  const steps = [
    { done: t.checklist.farm, title: tr("Create your farm"), text: tr("Done — this is it."), href: null },
    { done: t.checklist.blocks, title: tr("Add your blocks or fields"), text: tr("Where you grow: fields, blocks, greenhouses, orchard rows."), href: `${base}/workbook?sheet=blocks` },
    { done: t.checklist.crops, title: tr("Add or import your crops"), text: tr("Type them in, paste from Excel, or import an .xlsx file."), href: `${base}/workbook?sheet=crops` },
    { done: t.checklist.batches, title: tr("Create a planting batch"), text: tr("One row per planting — with its own date, block, spacing and watering."), href: `${base}/workbook?sheet=plantings` },
    { done: t.checklist.guide, title: tr("Write a stage guide (recommended)"), text: tr("Your instructions per growth stage, what workers check, and when to ask you."), href: `${base}/crops` },
    { done: t.checklist.tasks, title: tr("Add today's first task"), text: tr("Then this page shows what needs doing each day."), href: `${base}/tasks` },
  ];
  const setupDone = steps.every((s) => s.done);
  const nextStep = steps.find((s) => !s.done);

  return (
    <div>
      <PageHeader
        title={isNew ? tr("Welcome to {0}", [t.farm.name]) : tr("Today")}
        description={`${weekday}, ${tr.date(t.today)}`}
        guide="today"
        actions={
          <>
            {can(t.role, "tasks.manage") && <Link href={`${base}/tasks`} className="btn btn-secondary">{tr("+ Task")}</Link>}
            {can(t.role, "harvests.record") && t.counts.batches > 0 && <Link href={`${base}/harvests`} className="btn btn-secondary">{tr("+ Harvest")}</Link>}
            {can(t.role, "logs.write") && <Link href={`${base}/log`} className="btn btn-primary">{tr("+ Field note")}</Link>}
          </>
        }
      />

      {!setupDone && editor && (
        <section aria-labelledby="setup" className="card mb-8 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-forest-50 px-5 py-4">
            <div>
              <h2 id="setup" className="section-title">{tr("Getting started")}</h2>
              <p className="text-sm text-forest-800">{nextStep && <>{tr("Next:")}{" "}<strong>{tr(nextStep.title)}</strong></>}</p>
            </div>
            <div className="flex items-center gap-3" aria-label={tr("{0} of {1} steps done", [steps.filter((s) => s.done).length, steps.length])}>
              <div className="h-2 w-28 overflow-hidden rounded-full bg-white" aria-hidden="true"><div className="bar-x h-2 rounded-full bg-forest-500" style={{ width: `${(steps.filter((s) => s.done).length / steps.length) * 100}%` }} /></div>
              <span className="text-sm font-semibold text-forest-800">{steps.filter((s) => s.done).length}{" "}{tr("of")}{" "}{steps.length}{" "}{tr("done")}</span>
            </div>
          </div>
          <ol className="divide-y divide-line">
            {steps.map((s, i) => (
              <li key={s.title} className="flex items-center gap-4 px-5 py-3.5">
                <span aria-hidden="true" className={`flex h-7 w-7 flex-none items-center justify-center rounded-full text-xs font-bold ${s.done ? "bg-forest-600 text-white" : s === nextStep ? "bg-wheat text-forest-900" : "bg-paper text-muted"}`}>
                  {s.done ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className={`font-semibold ${s.done ? "text-muted" : ""}`}>
                    {tr(s.title)} <span className="sr-only">{s.done ? tr("(done)") : tr("(not done yet)")}</span>
                  </p>
                  {!s.done && <p className="text-sm text-muted">{tr(s.text)}</p>}
                </div>
                {!s.done && s.href && (
                  <Link href={s.href} className={s === nextStep ? "btn btn-primary btn-sm" : "btn btn-secondary btn-sm"}>
                    {s === nextStep ? tr("Start") : tr("Open")}
                  </Link>
                )}
              </li>
            ))}
          </ol>
        </section>
      )}

      {(t.counts.batches > 0 || t.tasksDue.length > 0) && (
        <div className="stagger mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat href={`${base}/tasks`} icon={ListChecks} label={tr("To do")} value={t.tasksDue.length} sub={overdue ? tr("{0} overdue", [overdue]) : t.tasksDue.length ? tr("due today") : tr("all clear")} tone={overdue ? "warn" : "plain"} />
          <Stat href={`${base}/fertiliser`} icon={Leaf} label={tr("Feeding this week")} value={feedingAll.filter((f) => !f.appliedOn).length} sub={feedingAll.some((f) => f.appliedOn) ? tr("{0} already applied", [feedingAll.filter((f) => f.appliedOn).length]) : tr("from your feeding plans")} />
          <Stat href={`${base}/season`} icon={Wheat} label={tr("Harvest in 2 weeks")} value={t.harvestSoon.length} sub={t.harvestSoon[0] ? tr("{0} first", [t.harvestSoon[0].batch_code]) : tr("{0} growing", [t.batches.length])} />
          <Stat href={`${base}/log`} icon={CircleHelp} label={tr("Questions waiting")} value={t.questions.length} sub={t.questions.length ? tr("from the team") : tr("none")} tone={t.questions.length ? "warn" : "plain"} />
        </div>
      )}

      {weather && (weather.status === "ok" || weather.status === "stale") && weather.alerts.length > 0 && (
        <section aria-labelledby="walerts" className="mb-8">
          <div className="mb-2 flex items-baseline justify-between">
            <h2 id="walerts" className="section-title">{tr("Weather alerts")}</h2>
            <Link href={`${base}/weather`} className="text-sm font-medium text-forest-700 hover:underline">{tr("Forecast")}</Link>
          </div>
          <WeatherAlerts alerts={weather.alerts} compact />
        </section>
      )}

      <div className="grid gap-8 xl:grid-cols-[1.1fr_1fr]">
        <section aria-labelledby="todo">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 id="todo" className="section-title">{tr("To do today")}</h2>
            <Link href={`${base}/tasks`} className="text-sm font-medium text-forest-700 hover:underline">{tr("All tasks")}</Link>
          </div>
          {t.tasksDue.length === 0 ? (
            <div className="card p-5 text-sm text-muted">{tr("Nothing due today.")}{" "}{can(t.role, "tasks.manage") ? <Link className="font-semibold text-forest-700 underline" href={`${base}/tasks`}>{tr("Add a task")}</Link> : null}
            </div>
          ) : (
            <ul className="stagger space-y-2.5">
              {t.tasksDue.map((task) => (
                <TaskItem key={task.id} farmId={farmId} task={task} today={t.today} canComplete={can(t.role, "tasks.complete")} canRecord={can(t.role, "applications.record")} />
              ))}
            </ul>
          )}

          {feeding.length > 0 && (
            <div className="mt-8">
              <h2 className="section-title mb-3">{tr("Feeding this week")}</h2>
              <ul className="card divide-y divide-line">
                {feeding.map((f) => (
                  <li key={f.key} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 text-sm">
                    <Leaf aria-hidden="true" className="h-4 w-4 flex-none text-clay" />
                    <div className="min-w-0 flex-1 basis-52">
                      <Link href={`${base}/batches/${f.batchId}`} className="font-semibold hover:underline">{tr(f.batchCode)}: {tr(f.title.replace(/^Feed: /, ""))}</Link>
                      <p className="text-muted">{f.plan ? tr(planText(f.plan)) : tr(f.details)}</p>
                    </div>
                    <span className="whitespace-nowrap text-xs text-muted">{tr.date(f.date)}</span>
                    {f.appliedOn && <span className="chip"><Check className="h-3 w-3" aria-hidden="true" />{" "}{tr("applied")}</span>}
                    {!f.appliedOn && can(t.role, "applications.record") && (
                      <Link className="btn btn-secondary btn-sm" href={`${base}/fertiliser?batch=${f.batchId}&step=${encodeURIComponent(f.key)}#record`}>{tr("Record")}<span className="sr-only"> {tr(f.batchCode)} {tr(f.title)}</span></Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {t.questions.length > 0 && (
            <div className="mt-8">
              <div className="mb-3 flex items-baseline justify-between">
                <h2 className="section-title">{tr("Questions for the owner")}</h2>
                <Link href={`${base}/log`} className="text-sm font-medium text-forest-700 hover:underline">{tr("Answer in the field log")}</Link>
              </div>
              <ul className="space-y-2.5">
                {t.questions.map((q) => (
                  <li key={q.id} className="card border-l-4 border-l-wheat p-4">
                    <p className="text-sm">{tr(q.note)}</p>
                    <p className="mt-1 text-xs text-muted">
                      {tr(q.recorded_by_name)} · {tr.date(q.logged_on)} {q.batch_code && <>{tr("· Batch")}{" "}{q.batch_code}</>}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <section aria-labelledby="growing">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 id="growing" className="section-title">{tr("Growing now")}</h2>
            <Link href={`${base}/season`} className="text-sm font-medium text-forest-700 hover:underline">{tr("Season plan")}</Link>
          </div>
          {t.batches.length === 0 ? (
            <div className="card p-5 text-sm text-muted">{tr("No active planting batches yet. Add them on the")}{" "}<Link className="font-semibold text-forest-700 underline" href={`${base}/workbook?sheet=plantings`}>{tr("Planting batches")}</Link>{" "}{tr("sheet.")}</div>
          ) : (
            <ul className="card divide-y divide-line">
              {t.batches.map((b) => {
                const day = b.stage.day;
                const pct = day !== null && day >= 0 && b.days_to_harvest ? Math.min(100, Math.round((day / b.days_to_harvest) * 100)) : null;
                const cur = b.stage.current;
                return (
                  <li key={b.id} className="px-4 py-3.5">
                    <div className="flex items-center gap-3">
                      <span aria-hidden="true" className="flex h-11 w-11 flex-none items-end justify-center overflow-hidden rounded-xl bg-forest-50 pb-0.5">
                        <CropArt kind={b.art as never} stage={pct === null ? 1 : Math.max(1, Math.round(pct / 20))} size={34} title={tr(b.label)} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <Link href={`${base}/batches/${b.id}`} className="truncate font-semibold text-forest-900 hover:underline">{b.batch_code} · {tr(b.label)}</Link>
                          <span className="flex-none text-xs text-muted">{b.block_name ?? tr("No block")}</span>
                        </div>
                        <div className="mt-1.5 flex items-center gap-2 text-xs text-muted">
                          <span className="flex-none">{day !== null && day >= 0 ? tr("Day {0}", [day]) : b.planted_on ? tr("Planting {0}", [tr.date(b.planted_on)]) : tr("Not planted yet")}</span>
                          {pct !== null && (
                            <span className="h-1.5 min-w-8 flex-1 overflow-hidden rounded-full bg-paper" role="img" aria-label={tr("{0}% of the way to first harvest", [pct])}>
                              <span className={`bar-x block h-1.5 rounded-full ${pct >= 100 ? "bg-clay" : "bg-forest-500"}`} style={{ width: `${pct}%` }} />
                            </span>
                          )}
                          {b.harvest.date && <span className="flex-none whitespace-nowrap">{pct !== null && pct >= 100 ? tr("Harvesting") : tr("Harvest {0}", [tr.date(b.harvest.date)])}</span>}
                        </div>
                      </div>
                    </div>
                    {cur ? (
                      <details className="group mt-2.5 text-sm" open={!editor}>
                        <summary className="flex cursor-pointer items-center text-[0.82rem] font-semibold text-forest-800">{tr("Stage:")}{" "}{tr(cur.name)}
                          <span className="ml-2 font-normal text-muted">{b.stage.confirmed ? tr("· confirmed by {0}", [b.stage.confirmed.confirmed_by_name ?? tr("the owner")]) : tr("· by the calendar")}</span>
                          {b.stage.startedToday && <span className="chip chip-warn ml-2">{tr("starts today")}</span>}
                          {b.stage.next && <span className="ml-2 font-normal text-muted">{tr("· next:")}{" "}{tr(b.stage.next.name)}{" "}{tr("in")}{" "}{b.stage.daysUntilNext}{" "}{tr("day")}{b.stage.daysUntilNext === 1 ? "" : "s"}</span>}
                        </summary>
                        {(cur.instructions || cur.workerChecks || cur.askOwnerWhen) && (
                          <div className="mt-2 space-y-1 rounded-xl bg-paper px-3 py-2.5">
                            {cur.instructions && <p className="whitespace-pre-line"><span className="font-semibold">{tr("Do:")}{" "}</span>{tr(cur.instructions)}</p>}
                            {cur.workerChecks && <p className="whitespace-pre-line"><span className="font-semibold">{tr("Check:")}{" "}</span>{tr(cur.workerChecks)}</p>}
                            {cur.askOwnerWhen && <p className="whitespace-pre-line text-clay"><span className="font-semibold">{tr("Ask the owner if:")}{" "}</span>{tr(cur.askOwnerWhen)}</p>}
                            {b.guide && <p className="pt-1 text-xs text-muted">{b.guide.reviewed ? tr("Guide version {0}", [b.guide.version]) : tr("From the crop library — not reviewed by the owner yet")}</p>}
                          </div>
                        )}
                      </details>
                    ) : !b.hasGuide && editor ? (
                      <p className="mt-2 text-xs text-muted">{tr("No stage guide yet.")}{" "}<Link className="inline-flex items-center font-medium text-forest-700 hover:underline" href={`${base}/crops/${b.crop_id}`}>{tr("Write one")}{" "}<ChevronRight className="h-3 w-3" aria-hidden="true" /></Link>
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
