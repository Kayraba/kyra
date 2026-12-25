"use client";
import { useT } from "@/i18n/client";
import { BarChart3, Banknote, BookOpen, CalendarRange, ChevronDown, CloudSun, FlaskConical, GanttChart, LayoutDashboard, LayoutGrid, ListChecks, Map, Menu, NotebookPen, Package, Printer, Settings, Sheet, Smartphone, Sparkles, Sun, Wheat, X, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

type Item = { href: string; label: string; icon: LucideIcon; money?: boolean };
// A short menu: what people use every day first, the rest behind "More".
const GROUPS: { title: string | null; items: Item[] }[] = [
  {
    title: null,
    items: [
      { href: "", label: "Today", icon: Sun },
      { href: "/tasks", label: "Tasks", icon: ListChecks },
    ],
  },
  {
    title: "Plan",
    items: [
      { href: "/season", label: "Season plan", icon: GanttChart },
      { href: "/crop-map", label: "Crop map", icon: LayoutGrid },
      { href: "/crops", label: "Crops & library", icon: BookOpen },
      { href: "/workbook", label: "Workbook", icon: Sheet },
      { href: "/map", label: "Farm map", icon: Map },
    ],
  },
  {
    title: "Record",
    items: [
      { href: "/harvests", label: "Harvests", icon: Wheat },
      { href: "/fertiliser", label: "Fertiliser", icon: FlaskConical },
      { href: "/log", label: "Field log", icon: NotebookPen },
      { href: "/seeds", label: "Seeds", icon: Package },
      { href: "/money", label: "Sales & costs", icon: Banknote, money: true },
      { href: "/posters", label: "Posters & print", icon: Printer },
    ],
  },
  {
    title: "Review",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
      { href: "/reports", label: "Reports", icon: BarChart3 },
    ],
  },
];
const MORE: Item[] = [
  { href: "/field", label: "Field mode (phone)", icon: Smartphone },
  { href: "/planning", label: "Planning", icon: CalendarRange },
  
  { href: "/weather", label: "Weather", icon: CloudSun },
  { href: "/assistant", label: "Assistant & photo check", icon: Sparkles },
];
const SETTINGS: Item = { href: "/settings", label: "Team & settings", icon: Settings };

function useActive(farmId: string) {
  const path = usePathname();
  const base = `/farms/${farmId}`;
  return { base, isActive: (href: string) => (href === "" ? path === base : path === base + href || path.startsWith(`${base}${href}/`)) };
}

function NavLink({ item, base, active, onNavigate }: { item: Item; base: string; active: boolean; onNavigate?: () => void }) {
  const tr = useT();
  return (
    <Link
      href={base + item.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={`group flex items-center gap-3 rounded-full px-3 py-[0.42rem] text-[0.9rem] font-medium transition-colors ${active ? "bg-forest-50 font-semibold text-forest-800" : "text-forest-900 hover:bg-paper hover:text-ink"}`}
    >
      <item.icon aria-hidden="true" className={`h-[18px] w-[18px] flex-none transition-colors ${active ? "text-forest-600" : "text-muted group-hover:text-forest-600"}`} strokeWidth={active ? 2.1 : 1.8} />
      <span className="truncate">{tr(item.label)}</span>
    </Link>
  );
}

/** The farm's menu. Used in the desktop sidebar and inside the phone drawer. */
export function FarmNavList({ farmId, showMoney, onNavigate }: { farmId: string; showMoney: boolean; onNavigate?: () => void }) {
  const tr = useT();
  const { base, isActive } = useActive(farmId);
  const inMore = MORE.some((m) => isActive(m.href));
  const [more, setMore] = useState(false);
  const open = more || inMore;
  return (
    <div className="space-y-4">
      {GROUPS.map((g, gi) => (
        <div key={g.title ?? gi}>
          {g.title && <p className="px-3 pb-1.5 text-[0.68rem] font-semibold uppercase tracking-[0.08em] text-muted">{tr(g.title)}</p>}
          <ul className="space-y-0.5">
            {g.items.filter((it) => !it.money || showMoney).map((it) => (
              <li key={it.href}><NavLink item={it} base={base} active={isActive(it.href)} onNavigate={onNavigate} /></li>
            ))}
          </ul>
        </div>
      ))}
      <div>
        <button
          type="button"
          aria-expanded={open}
          aria-controls="nav-more"
          onClick={() => setMore((m) => !m)}
          className="flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-[0.68rem] font-semibold uppercase tracking-[0.08em] text-muted hover:bg-paper hover:text-ink"
        >{tr("More tools")}<ChevronDown aria-hidden="true" className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
        {open && (
          <ul id="nav-more" className="mt-1 space-y-0.5 fade-in">
            {MORE.map((it) => (
              <li key={it.href}><NavLink item={it} base={base} active={isActive(it.href)} onNavigate={onNavigate} /></li>
            ))}
          </ul>
        )}
      </div>
      <ul className="border-t border-line pt-3">
        <li><NavLink item={SETTINGS} base={base} active={isActive(SETTINGS.href)} onNavigate={onNavigate} /></li>
      </ul>
    </div>
  );
}

/** Phones and tablets: a bottom bar with the daily essentials, and the full menu in a drawer. */
export function FarmNavMobile({ farmId, showMoney, footer }: { farmId: string; showMoney: boolean; footer?: React.ReactNode }) {
  const tr = useT();
  const { base, isActive } = useActive(farmId);
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    panel.current?.querySelector<HTMLElement>("a,button")?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
      prev?.focus();
    };
  }, [open]);
  const quick = [
    { href: "", label: tr("Today"), icon: Sun },
    { href: "/field", label: tr("Field"), icon: Smartphone },
    { href: "/tasks", label: tr("Tasks"), icon: ListChecks },
    { href: "/log", label: tr("Log"), icon: NotebookPen },
  ];
  return (
    <>
      <nav aria-label={tr("Quick links")} className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        <ul className="grid grid-cols-5">
          {quick.map((q) => {
            const active = isActive(q.href);
            return (
              <li key={q.href}>
                <Link href={base + q.href} aria-current={active ? "page" : undefined} className={`relative flex flex-col items-center gap-0.5 py-2 text-[0.7rem] font-semibold transition-colors ${active ? "text-forest-700" : "text-muted"}`}>
                  {active && <span aria-hidden="true" className="absolute top-0 h-0.5 w-8 rounded-full bg-forest-600" />}
                  <q.icon aria-hidden="true" className="h-5 w-5" strokeWidth={active ? 2.2 : 1.8} />
                  {tr(q.label)}
                </Link>
              </li>
            );
          })}
          <li>
            <button type="button" onClick={() => setOpen(true)} aria-expanded={open} aria-controls="farm-menu" className="flex w-full flex-col items-center gap-0.5 py-2 text-[0.7rem] font-semibold text-muted">
              <Menu aria-hidden="true" className="h-5 w-5" strokeWidth={1.8} />{tr("More")}</button>
          </li>
        </ul>
      </nav>

      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button type="button" aria-label={tr("Close menu")} className="fade-in absolute inset-0 bg-ink/40" onClick={() => setOpen(false)} />
          <div ref={panel} id="farm-menu" role="dialog" aria-modal="true" aria-label={tr("Farm menu")} className="slide-in absolute inset-y-0 right-0 flex w-[min(20rem,88vw)] flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between px-4 pb-2 pt-4">
              <p className="font-display text-lg font-semibold text-forest-900">{tr("Menu")}</p>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)} aria-label={tr("Close menu")}><X className="h-5 w-5" /></button>
            </div>
            <div className="flex-1 overflow-y-auto px-3 pb-4">
              <FarmNavList farmId={farmId} showMoney={showMoney} onNavigate={() => setOpen(false)} />
            </div>
            {footer && <div className="border-t border-line p-3">{footer}</div>}
          </div>
        </div>
      )}
    </>
  );
}
