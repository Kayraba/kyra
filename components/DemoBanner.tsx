import { useT } from "@/i18n/server";
/** Shown on every page when Kyra runs in demo mode (separate sample database). */
export function DemoBanner() {
  const tr = useT();
  if (process.env.KYRA_DEMO !== "true") return null;
  return (
    <>
      {/* The sidebar sits below the banner on wide screens. */}
      <style>{tr("@media (min-width: 64rem) { :root { --demo-h: 2rem; } }")}</style>
      <div role="note" className="z-50 flex min-h-8 items-center justify-center bg-[#e9c46a] px-4 py-1 text-center text-[0.82rem] font-medium text-forest-900 lg:sticky lg:top-0">{tr("Demo — sample data only, kept in a separate database. Nothing here is real, and your own Kyra is not affected.")}</div>
    </>
  );
}
