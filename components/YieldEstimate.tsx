import { useT } from "@/i18n/server";
import type { YieldEstimate as Est } from "@/domain/yield";

export function YieldEstimate({ items, perBatch }: { items: { unit: string | null; estimate: Est }[]; perBatch: boolean }) {
  const tr = useT();
  return (
    <div className="space-y-3">
      {items.map(({ unit, estimate: e }, i) => (
        <div key={unit ?? i} className="card p-5 text-sm">
          {!e.ok ? (
            <>
              <p className="font-semibold">{tr("Not enough history yet")}</p>
              <p className="mt-1 text-muted">{tr(e.reason)}</p>
              <p className="mt-2 text-xs text-muted">{tr("Kyra only estimates from your own finished batches (status “finished”, with a planted quantity and recorded harvests). It won't guess.")}</p>
            </>
          ) : (
            <>
              {perBatch && e.projected ? (
                <p className="text-base">{tr("Likely harvest:")}{" "}<strong>{tr("about")}{" "}{e.projected.median} {tr(e.unit)}</strong>
                  <span className="text-muted">{" "}{tr("(range")}{" "}{e.projected.low}–{e.projected.high} {tr(e.unit)})</span>
                </p>
              ) : (
                <p className="text-base">{tr("Typical yield:")}{" "}<strong>{e.perPlant.median} {tr(e.unit)}{" "}{tr("per planted unit")}</strong> <span className="text-muted">{tr("(range")}{" "}{e.perPlant.low}–{e.perPlant.high})</span></p>
              )}
              {perBatch && !e.projected && <p className="mt-1 text-muted">{tr("Add a planted quantity to this batch to get a total estimate.")}</p>}
              <p className="mt-2 text-xs text-muted">{tr("Based on")}{" "}{e.used.length}{" "}{tr("finished batch")}{e.used.length === 1 ? "" : tr("es")}: {e.used.map((u) => `${u.code} (${u.perPlant} ${e.unit}/unit)`).join(", ")}.
                {e.backtestError !== null ? tr(" When tested on past batches, estimates were off by {0}% on average.", [e.backtestError]) : tr(" Accuracy can't be measured until there are 4 or more finished batches.")}
                {" "}{tr("Weather, pests and pruning aren't taken into account.")}</p>
            </>
          )}
        </div>
      ))}
    </div>
  );
}
