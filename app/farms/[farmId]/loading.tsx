import { useT } from "@/i18n/server";
/** Shown instantly while a farm page loads. */
export default function Loading() {
  const tr = useT();
  return (
    <div aria-busy="true" aria-live="polite" className="animate-pulse">
      <span className="sr-only">{tr("Loading…")}</span>
      <div className="mb-3 h-9 w-56 rounded-lg bg-line/70" />
      <div className="mb-8 h-4 w-96 max-w-full rounded bg-line/60" />
      <div className="grid gap-4 md:grid-cols-3">
        {[0, 1, 2].map((i) => <div key={i} className="h-24 rounded-2xl bg-white" />)}
      </div>
      <div className="mt-6 h-64 rounded-2xl bg-white" />
    </div>
  );
}
