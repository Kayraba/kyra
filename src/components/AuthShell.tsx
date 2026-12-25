import { useT } from "@/i18n/server";
import { Logo } from "./Logo";
import { LanguageSwitch } from "./LanguageSwitch";

export function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  const tr = useT();
  return (
    <main id="main" className="grid min-h-screen lg:grid-cols-[1fr_1.1fr]">
      <section className="hidden flex-col justify-between bg-forest-800 p-12 text-forest-50 lg:flex">
        <Logo light />
        <div>
          <p className="font-display text-4xl leading-tight text-white">{tr("Your farm's plan, records and know-how — in one place.")}</p>
          <ul className="mt-8 space-y-3 text-forest-100">
            <li>{tr("• Every crop and planting batch in an Excel-style workbook")}</li>
            <li>{tr("• Your own stage-by-stage instructions for workers")}</li>
            <li>{tr("• Today's work, harvests and questions at a glance")}</li>
          </ul>
        </div>
        <p className="text-sm text-forest-200">{tr("Your records belong to you. Export them to Excel at any time.")}</p>
      </section>
      <section className="flex items-center justify-center px-5 py-12">
        <div className="w-full max-w-md">
          <div className="mb-8 flex items-center justify-between gap-3">
            <span className="lg:invisible"><Logo /></span>
            <LanguageSwitch />
          </div>
          <h1 className="font-display text-3xl font-semibold text-forest-900">{tr(title)}</h1>
          <p className="mb-7 mt-2 text-muted">{tr(subtitle)}</p>
          {children}
        </div>
      </section>
    </main>
  );
}
