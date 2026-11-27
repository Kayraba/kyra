"use client";
import { Languages } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { setLocaleAction } from "@/app/locale-actions";
import { LOCALES, LOCALE_NAMES, type Locale } from "@/i18n/core";
import { useT } from "@/i18n/client";

/** FR | EN — switches the whole interface and remembers the choice on this device. */
export function LanguageSwitch({ className = "" }: { className?: string }) {
  const tr = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const pick = (l: Locale) =>
    start(async () => {
      await setLocaleAction(l);
      router.refresh();
    });
  return (
    <div role="group" aria-label={tr("Language")} className={`lang-switch ${pending ? "opacity-60" : ""} ${className}`}>
      <Languages className="hidden h-3.5 w-3.5 text-muted sm:block" aria-hidden="true" />
      {LOCALES.map((l) => (
        <button key={l} type="button" lang={l} aria-pressed={tr.locale === l} title={LOCALE_NAMES[l]} disabled={pending} onClick={() => tr.locale !== l && pick(l)} className={tr.locale === l ? "is-on" : ""}>
          {l.toUpperCase()}
          <span className="sr-only"> — {LOCALE_NAMES[l]}</span>
        </button>
      ))}
    </div>
  );
}
