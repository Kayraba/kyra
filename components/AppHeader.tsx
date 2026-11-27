import { useT } from "@/i18n/server";
import Link from "next/link";
import { Logo } from "./Logo";
import { LanguageSwitch } from "./LanguageSwitch";
import { SignOutButton } from "./SignOutButton";
import type { SessionUser } from "@/server/auth-core";

export function AppHeader({ user, children }: { user: SessionUser; children?: React.ReactNode }) {
  const tr = useT();
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-white/90 backdrop-blur no-print">
      <div className="mx-auto flex h-16 max-w-[1100px] items-center gap-4 px-4 md:px-8">
        <Logo href="/farms" />
        <div className="min-w-0 flex-1 overflow-hidden">{children}</div>
        <nav aria-label={tr("Account")} className="flex items-center gap-1">
          <Link href="/guide" className="btn btn-ghost btn-sm hidden md:inline-flex">{tr("Guide")}</Link>
          <Link href="/account" className="btn btn-ghost btn-sm hidden sm:inline-flex" title={user.email}>
            {tr(user.name.split(" ")[0])}
          </Link>
          <LanguageSwitch />
          <SignOutButton />
        </nav>
      </div>
    </header>
  );
}
