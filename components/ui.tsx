import { useT } from "@/i18n/server";
import { CircleHelp, Info, Sprout, type LucideIcon } from "lucide-react";
import Link from "next/link";

export function PageHeader({ title, description, actions, guide }: { title: string; description?: React.ReactNode; actions?: React.ReactNode; guide?: string }) {
  const tr = useT();
  return (
    <header className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <h1 className="font-display text-[1.75rem] leading-tight text-forest-900">{tr(title)}</h1>
          {guide && (
            <Link href={`/guide#${guide}`} title={tr("How does this page work?")} className="no-print flex h-7 w-7 flex-none items-center justify-center rounded-full text-muted transition-colors hover:bg-forest-50 hover:text-forest-700">
              <CircleHelp aria-hidden="true" className="h-[18px] w-[18px]" strokeWidth={1.8} />
              <span className="sr-only">{tr("How does this page work?")}</span>
            </Link>
          )}
        </div>
        {description && <p className="mt-1 max-w-2xl text-[0.95rem] leading-relaxed text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2 no-print">{actions}</div>}
    </header>
  );
}

/** A short explanation shown right next to an action. */
export function Hint({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <p className={`flex gap-2 text-[0.83rem] leading-snug text-muted ${className}`}>
      <Info aria-hidden="true" className="mt-[1px] h-4 w-4 flex-none text-forest-600" strokeWidth={2} />
      <span>{children}</span>
    </p>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  const tr = useT();
  return (
    <div className="card flex flex-col items-center px-6 py-12 text-center">
      <div aria-hidden="true" className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-forest-50 text-forest-700">
        <Sprout className="h-6 w-6" strokeWidth={1.8} />
      </div>
      <h2 className="font-display text-xl font-semibold text-forest-900">{tr(title)}</h2>
      {children && <div className="mt-2 max-w-md text-sm leading-relaxed text-muted">{children}</div>}
      {action && <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

export function Alert({ tone = "info", children }: { tone?: "info" | "error" | "success" | "warn"; children: React.ReactNode }) {
  const styles = {
    info: "bg-forest-50 border-forest-100 text-forest-800",
    success: "bg-forest-50 border-forest-200 text-forest-800",
    error: "bg-red-50 border-red-200 text-red-800",
    warn: "bg-amber-50 border-amber-200 text-amber-900",
  }[tone];
  return (
    <div role={tone === "error" ? "alert" : "status"} className={`rounded-xl border px-4 py-3 text-sm ${styles}`}>
      {children}
    </div>
  );
}

export function Field({ label, hint, children, htmlFor }: { label: string; hint?: string; children: React.ReactNode; htmlFor: string }) {
  const tr = useT();
  return (
    <div>
      <label htmlFor={htmlFor} className="label">
        {tr(label)}
      </label>
      {children}
      {hint && <p className="hint">{tr(hint)}</p>}
    </div>
  );
}

/** A headline number. Links to the page behind it when given an href. */
export function Stat({ label, value, sub, href, icon: Icon, tone = "plain" }: { label: string; value: React.ReactNode; sub?: React.ReactNode; href?: string; icon?: LucideIcon; tone?: "plain" | "warn" | "good" }) {
  const tr = useT();
  const body = (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="stat-label">{tr(label)}</span>
        {Icon && (
          <span aria-hidden="true" className={`flex h-7 w-7 flex-none items-center justify-center rounded-lg ${tone === "warn" ? "bg-amber-50 text-amber-700" : "bg-forest-50 text-forest-600"}`}>
            <Icon className="h-4 w-4" strokeWidth={2} />
          </span>
        )}
      </div>
      <p className={`stat-value ${tone === "warn" ? "!text-amber-800" : ""}`}>{value}</p>
      {sub && <p className="mt-0.5 truncate text-xs text-muted">{sub}</p>}
    </>
  );
  return href ? <Link href={href} className="stat card-link block">{body}</Link> : <div className="stat">{body}</div>;
}
