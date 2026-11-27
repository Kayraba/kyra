import { getT } from "@/i18n/server";
import Link from "next/link";
import { LanguageSwitch } from "@/components/LanguageSwitch";
import { ArrowLeftRight, BookOpenText } from "lucide-react";
import { loadFarm } from "@/server/page";
import { FarmNavList, FarmNavMobile } from "@/components/FarmNav";
import { Logo, LogoMark } from "@/components/Logo";
import { SignOutButton } from "@/components/SignOutButton";
import { can } from "@/domain/permissions";

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";

export default async function FarmLayout({ children, params }: { children: React.ReactNode; params: Promise<{ farmId: string }> }) {
  const tr = await getT();
  const { farmId } = await params;
  const { user, farm, role } = await loadFarm(farmId);
  const showMoney = can(role, "finance.view");
  const linkClass = "rounded-lg px-2 py-1.5 text-xs font-medium text-muted hover:bg-paper hover:text-ink";
  const footer = (
    <>
      <Link href="/account" className="flex items-center gap-2.5 rounded-lg p-1.5 hover:bg-paper" title={user.email}>
        <span aria-hidden="true" className="flex h-8 w-8 flex-none items-center justify-center rounded-full bg-forest-100 text-xs font-bold text-forest-800">{tr(initials(user.name))}</span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold leading-tight">{tr(user.name)}</span>
          <span className="block text-xs first-letter:uppercase leading-tight text-muted">{tr(role)}</span>
        </span>
      </Link>
      <div className="mt-1 flex items-center justify-between gap-1">
        <Link href="/farms" className={`flex items-center gap-1.5 whitespace-nowrap ${linkClass}`}><ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />{" "}{tr("Switch farm")}</Link>
        <Link href="/guide" className={`flex items-center gap-1.5 whitespace-nowrap ${linkClass}`}><BookOpenText className="h-3.5 w-3.5" aria-hidden="true" />{" "}{tr("Guide")}</Link>
      </div>
      <div className="mt-1 flex items-center justify-between gap-2">
        <LanguageSwitch />
        <SignOutButton />
      </div>
    </>
  );
  return (
    <div className="lg:flex">
      {/* Desktop: one calm sidebar with everything in it. */}
      <aside className="no-print hidden border-r border-line bg-white lg:sticky lg:top-[var(--demo-h,0px)] lg:flex lg:h-[calc(100vh-var(--demo-h,0px))] lg:w-[15.5rem] lg:flex-none lg:flex-col">
        <div className="px-5 pb-1 pt-5"><Logo href="/farms" /></div>
        <Link href={`/farms/${farm.id}`} className="mx-3 mt-3 rounded-xl border border-line bg-paper/60 px-3 py-2.5 hover:border-[#c5cdc2]">
          <span className="block truncate text-sm font-semibold text-forest-900">{tr(farm.name)}</span>
          {farm.location && <span className="block truncate text-xs text-muted">{tr(farm.location)}</span>}
        </Link>
        <nav aria-label={tr("Farm sections")} className="mt-4 flex-1 overflow-y-auto px-3 pb-4">
          <FarmNavList farmId={farm.id} showMoney={showMoney} />
        </nav>
        <div className="border-t border-line p-3">{footer}</div>
      </aside>

      <div className="min-w-0 flex-1">
        {/* Phones and tablets: a slim top bar; the menu lives in the bottom bar. */}
        <header className="no-print sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line bg-white/90 px-4 backdrop-blur lg:hidden">
          <Link href="/farms" aria-label={tr("Your farms")}><LogoMark size={30} /></Link>
          <Link href={`/farms/${farm.id}`} className="min-w-0 flex-1 truncate text-sm font-semibold text-forest-900">{tr(farm.name)}</Link>
          <Link href="/account" aria-label={tr("Your account ({0})", [user.name])} className="flex h-8 w-8 flex-none items-center justify-center rounded-full bg-forest-100 text-xs font-bold text-forest-800">{tr(initials(user.name))}</Link>
        </header>
        <main id="main" className="mx-auto w-full max-w-[1360px] px-4 pb-28 pt-6 md:px-8 lg:pb-16 lg:pt-8">{children}</main>
      </div>

      <FarmNavMobile farmId={farm.id} showMoney={showMoney} footer={footer} />
    </div>
  );
}
