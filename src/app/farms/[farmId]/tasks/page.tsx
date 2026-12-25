import { getT } from "@/i18n/server";
import type { Metadata } from "next";
import { loadFarm } from "@/server/page";
import { listTasks } from "@/server/operations";
import { farmOptions } from "@/server/options";
import { can } from "@/domain/permissions";
import { addDays, todayIn } from "@/domain/dates";
import { weekStart } from "@/domain/season";
import { EmptyState, Hint, PageHeader } from "@/components/ui";
import { TaskItem } from "@/components/TaskItem";
import { TaskForm } from "@/components/Forms";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { BoardCard } from "@/components/BoardCard";
import { formatMinutes } from "@/domain/time";
import { cachedForecast } from "@/server/weather";
import { weatherText } from "@/domain/weather";
import { isIsoDate } from "@/domain/dates";

export async function generateMetadata(): Promise<Metadata> {
  const tr = await getT();
  return { title: tr("Tasks") };
}

export default async function Tasks({ params, searchParams }: { params: Promise<{ farmId: string }>; searchParams: Promise<{ show?: string; week?: string }> }) {
  const tr = await getT();
  const { farmId } = await params;
  const { show, week: weekParam } = await searchParams;
  const { user, db, role, farm } = await loadFarm(farmId);
  const today = todayIn(farm.timezone);
  const mine = show === "mine";
  const done = show === "done";
  const week = show === "week";
  const board = show === "board";
  const ws = weekStart(today);
  // The week board shows one Monday-to-Sunday week, done and open jobs together.
  const boardStart = board && weekParam && isIsoDate(weekParam) ? weekStart(weekParam) : ws;
  const boardDays = Array.from({ length: 7 }, (_, i) => addDays(boardStart, i));
  const tasks = board ? await listTasks(db, user.id, farmId, { from: boardStart, to: boardDays[6] }) : await listTasks(db, user.id, farmId, { status: done ? "done" : "open", mine });
  const overdue = board && boardStart === ws ? (await listTasks(db, user.id, farmId, { status: "open", to: addDays(ws, -1) })) : [];
  const forecast = board ? await cachedForecast(db, farmId) : new Map();
  const complete = can(role, "tasks.complete");
  const days = Array.from({ length: 14 }, (_, i) => addDays(ws, i));
  const opts = await farmOptions(db, farmId);
  const manage = can(role, "tasks.manage");
  const tab = (key: string | undefined, label: string) => (
    <Link href={`/farms/${farmId}/tasks${key ? `?show=${key}` : ""}`} className={`btn btn-sm ${show === key ? "btn-primary" : "btn-secondary"}`} aria-current={show === key ? "page" : undefined}>{tr(label)}</Link>
  );
  return (
    <div>
      <PageHeader title={tr("Tasks")} guide="tasks" description={tr("Jobs for the team.")} />
      <div className={board ? "space-y-8" : "grid gap-8 xl:grid-cols-[1fr_420px]"}>
        <section>
          <nav className="mb-4 flex flex-wrap gap-2" aria-label={tr("Task filters")}>
            {tab(undefined, "To do")}
            {tab("board", "Week board")}
            {tab("week", "By day (2 weeks)")}
            {tab("mine", "Assigned to me")}
            {tab("done", "Done")}
          </nav>
          {board ? (
            <div>
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <Link href={`/farms/${farmId}/tasks?show=board&week=${addDays(boardStart, -7)}`} className="btn btn-secondary btn-sm" aria-label={tr("Previous week")}><ChevronLeft className="h-4 w-4" aria-hidden="true" /></Link>
                <Link href={`/farms/${farmId}/tasks?show=board`} className={`btn btn-sm ${boardStart === ws ? "btn-primary" : "btn-secondary"}`}>{tr("This week")}</Link>
                <Link href={`/farms/${farmId}/tasks?show=board&week=${addDays(boardStart, 7)}`} className="btn btn-secondary btn-sm" aria-label={tr("Next week")}><ChevronRight className="h-4 w-4" aria-hidden="true" /></Link>
                <h2 className="ml-1 font-display text-lg font-semibold text-ink">
                  {new Date(`${boardStart}T00:00:00Z`).toLocaleDateString(tr.intl, { timeZone: "UTC", day: "numeric", month: "short" })} – {new Date(`${boardDays[6]}T00:00:00Z`).toLocaleDateString(tr.intl, { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" })}
                </h2>
                {(() => {
                  const open = tasks.filter((t) => t.status === "open");
                  const total = open.reduce((a, t) => a + (t.estimate_minutes ?? 0), 0);
                  return <p className="ml-auto text-sm text-muted">{open.length}{" "}{tr("open ·")}{" "}{tasks.length - open.length}{" "}{tr("done")}{total ? tr(" · {0} estimated", [formatMinutes(total)]) : ""}</p>;
                })()}
              </div>
              {overdue.length > 0 && (
                <div className="mb-4 rounded-2xl border border-[#eec2b4] bg-[#fdf1ea] p-3">
                  <h3 className="mb-2 text-sm font-semibold text-clay">{tr("Overdue from earlier weeks (")}{overdue.length})</h3>
                  <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">{overdue.slice(0, 12).map((t) => <BoardCard key={t.id} farmId={farmId} task={t} overdue canComplete={complete} canManage={manage} />)}</ul>
                  {overdue.length > 12 && <p className="mt-2 text-xs text-muted">{tr("Showing 12 of")}{" "}{overdue.length}{tr(". The rest are under “Open”.")}</p>}
                </div>
              )}
              <div className="board" role="list" aria-label={tr("Week board")} tabIndex={0}>
                {boardDays.map((d) => {
                  const list = tasks.filter((t) => t.due_on === d);
                  const open = list.filter((t) => t.status === "open");
                  const minutes = open.reduce((a, t) => a + (t.estimate_minutes ?? 0), 0);
                  const unknown = open.filter((t) => !t.estimate_minutes).length;
                  const w = forecast.get(d);
                  const date = new Date(`${d}T00:00:00Z`);
                  return (
                    <section key={d} role="listitem" className={`board-col ${d === today ? "is-today" : ""} ${d < today ? "is-past" : ""}`} aria-label={date.toLocaleDateString(tr.intl, { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" })}>
                      <header className="board-head">
                        <div className="flex items-baseline justify-between gap-2">
                          <h3 className="font-display text-[0.95rem] font-semibold text-ink">{date.toLocaleDateString(tr.intl, { timeZone: "UTC", weekday: "long" })}</h3>
                          {d === today && <span className="chip chip-solid">{tr("Today")}</span>}
                        </div>
                        <p className="text-xs text-muted">{date.toLocaleDateString(tr.intl, { timeZone: "UTC", day: "numeric", month: "short" })}</p>
                        <p className="mt-2 text-xs text-forest-900" title={w ? weatherText(w.code) : undefined}>
                          {w && w.tMax !== null ? <><span className="font-semibold tabular">{Math.round(w.tMax)}°</span>{w.tMin !== null && <span className="text-muted tabular"> / {Math.round(w.tMin)}°</span>} <span className="text-muted">· {weatherText(w.code)}</span></> : <span className="text-muted">{tr("No forecast")}</span>}
                        </p>
                        <p className="mt-1 text-[0.7rem] uppercase tracking-wide text-muted">{tr("Estimated time")}</p>
                        <p className="font-display text-lg font-semibold leading-tight text-ink tabular">{minutes ? formatMinutes(minutes) : "—"}{unknown > 0 && <span className="ml-1 text-[0.7rem] font-normal text-muted">+ {unknown}{" "}{tr("without a time")}</span>}</p>
                      </header>
                      {list.length === 0 ? <p className="px-1 py-3 text-xs text-muted">{tr("Nothing planned.")}</p> : <ul className="space-y-2">{list.map((t) => <BoardCard key={t.id} farmId={farmId} task={t} canComplete={complete} canManage={manage} />)}</ul>}
                    </section>
                  );
                })}
              </div>
              <Hint className="mt-3">{tr("Times are the ones you set — Kyra never guesses how long a job takes. The forecast is the last one loaded on the Weather page.")}</Hint>
            </div>
          ) : week ? (
            <div className="space-y-5">
              {tasks.some((t) => t.due_on && t.due_on < ws) && (
                <div><h3 className="mb-2 text-sm font-semibold text-clay">{tr("Overdue")}</h3><ul className="space-y-2">{tasks.filter((t) => t.due_on && t.due_on < ws).map((t) => <TaskItem key={t.id} farmId={farmId} task={t} today={today} canComplete={can(role, "tasks.complete")} canManage={manage} canRecord={can(role, "applications.record")} />)}</ul></div>
              )}
              {days.map((d) => {
                const list = tasks.filter((t) => t.due_on === d);
                return (
                  <div key={d}>
                    <h3 className={`mb-2 text-sm font-semibold ${d === today ? "text-forest-700" : "text-muted"}`}>{new Date(`${d}T00:00:00Z`).toLocaleDateString(tr.intl, { timeZone: "UTC", weekday: "long", day: "numeric", month: "short" })}{d === today ? tr(" · today") : ""} <span className="font-normal">({list.length})</span></h3>
                    {list.length > 0 && <ul className="space-y-2">{list.map((t) => <TaskItem key={t.id} farmId={farmId} task={t} today={today} canComplete={can(role, "tasks.complete")} canManage={manage} canRecord={can(role, "applications.record")} />)}</ul>}
                  </div>
                );
              })}
            </div>
          ) : tasks.length === 0 ? (
            <EmptyState title={done ? tr("Nothing finished yet") : tr("No open tasks")}>
              {manage ? tr("Add the first task with the form. Tasks due today show up on the Today page.") : tr("Nothing to do here right now.")}
            </EmptyState>
          ) : (
            <ul className="space-y-3">
              {tasks.map((t) => <TaskItem key={t.id} farmId={farmId} task={t} today={today} canComplete={can(role, "tasks.complete")} canManage={manage} canRecord={can(role, "applications.record")} />)}
            </ul>
          )}
        </section>
        {manage && (
          <aside className={board ? "max-w-xl" : undefined}>
            <div className={`card p-5 ${board ? "" : "xl:sticky xl:top-8"}`}>
              <h2 className="mb-1 font-display text-xl font-semibold text-forest-900">{tr("Add a task")}</h2>
              <Hint className="mb-4">{tr("Link it to a batch or block so workers know exactly where. Use “Repeat” for regular jobs like irrigation checks.")}</Hint>
              <TaskForm farmId={farmId} today={today} members={opts.members} batches={opts.batches} blocks={opts.blocks} />
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
