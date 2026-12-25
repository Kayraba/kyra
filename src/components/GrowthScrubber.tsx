"use client";
// Landing-page demo: drag (or use the arrow keys on) a slider to watch a crop grow through
// Kyra's six drawn stages. Purely illustrative — it shows no growing advice and saves nothing.
import { useId, useState } from "react";
import { useT } from "@/i18n/client";
import { CropArt } from "./CropArt";
import type { ArtKind } from "@/domain/library";

const CROPS: { kind: ArtKind; name: string }[] = [
  { kind: "tomato", name: "Tomato" },
  { kind: "lettuce", name: "Lettuce" },
  { kind: "okra", name: "Okra" },
  { kind: "carrot", name: "Carrot" },
  { kind: "courgette", name: "Courgette" },
];

const STAGES = ["Sprout", "Seedling", "Young plant", "Growing", "Flowering", "Ready to harvest"];

export function GrowthScrubber() {
  const tr = useT();
  const id = useId();
  const [crop, setCrop] = useState<ArtKind>("tomato");
  const [stage, setStage] = useState(2);
  const name = CROPS.find((c) => c.kind === crop)!.name;
  const valueText = tr("{0}: stage {1} of 6, {2}", [tr(name), stage + 1, tr(STAGES[stage]!)]);
  return (
    <div className="card scrubber p-5 md:p-7">
      <div role="radiogroup" aria-label={tr("Crop to show")} className="flex flex-wrap gap-2">
        {CROPS.map((c) => (
          <button
            key={c.kind}
            type="button"
            role="radio"
            aria-checked={crop === c.kind}
            onClick={() => setCrop(c.kind)}
            className={`btn btn-sm ${crop === c.kind ? "btn-primary" : "btn-secondary"}`}
          >
            {tr(c.name)}
          </button>
        ))}
      </div>

      <div className="mt-5 grid items-center gap-6 sm:grid-cols-[auto_1fr]">
        <div className="glass-well mx-auto flex h-[168px] w-[168px] items-end justify-center rounded-2xl pb-2" aria-hidden="true">
          <CropArt key={`${crop}-${stage}`} kind={crop} stage={stage} size={150} />
        </div>
        <div>
          <p className="text-sm text-muted">{tr("Stage {0} of 6", [stage + 1])}</p>
          <p className="font-display text-2xl font-semibold text-forest-900" aria-live="polite">{tr(STAGES[stage]!)}</p>
          <label htmlFor={id} className="sr-only">{tr("Growth stage")}</label>
          <input
            id={id}
            type="range"
            min={0}
            max={5}
            step={1}
            value={stage}
            aria-valuetext={valueText}
            onChange={(e) => setStage(Number(e.target.value))}
            className="scrubber-range mt-4 w-full"
            style={{ ["--fill" as string]: `${(stage / 5) * 100}%` }}
          />
          <ol className="mt-2 grid grid-cols-6 gap-1 text-center text-[11px] leading-tight text-muted" aria-hidden="true">
            {STAGES.map((s, i) => (
              <li key={s}>
                <button type="button" tabIndex={-1} onClick={() => setStage(i)} className={`w-full ${i === stage ? "font-semibold text-forest-900" : ""}`}>
                  {tr(s)}
                </button>
              </li>
            ))}
          </ol>
        </div>
      </div>
      <p className="mt-5 text-sm text-muted">{tr("In Kyra each batch shows the stage it has reached, with your own instructions for that stage.")}</p>
    </div>
  );
}
