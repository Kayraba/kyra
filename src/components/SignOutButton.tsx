"use client";
import { useT } from "@/i18n/client";
import { signOutAction } from "@/app/auth-actions";

/** Signs out and removes Field mode's offline copies from this device. */
export function SignOutButton() {
  const tr = useT();
  return (
    <form
      action={signOutAction}
      onSubmit={() => {
        try {
          for (const k of Object.keys(localStorage)) if (k.startsWith("kyra:field:")) localStorage.removeItem(k);
          if ("caches" in window) void caches.delete("kyra-field-v1");
        } catch {}
      }}
    >
      <button className="whitespace-nowrap rounded-lg px-2 py-1.5 text-xs font-medium text-muted hover:bg-paper hover:text-ink" type="submit">{tr("Sign out")}</button>
    </form>
  );
}
