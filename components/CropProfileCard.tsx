import { useT } from "@/i18n/server";
import { Check, Droplets, Fence, FlaskConical, Leaf, Sun, Thermometer, type LucideIcon } from "lucide-react";
// Infographic-style crop profile: stages with pictures, key factors, care tips, problems, harvest tips, feeding plan.
import type { CropProfile } from "@/domain/library";
import { CropArt, artStageFor } from "./CropArt";

export interface ProfileStage {
  name: string;
  startsDay: number;
  instructions?: string | null;
}
export interface ProfileFeed {
  day: number;
  repeatEveryDays?: number | null;
  repeatUntilDay?: number | null;
  stage?: string | null;
  feed: string;
  how?: string | null;
}

const FACTORS: { key: keyof CropProfile["factors"]; label: string; icon: LucideIcon }[] = [
  { key: "sun", label: "Sunlight", icon: Sun },
  { key: "temperature", label: "Temperature", icon: Thermometer },
  { key: "ph", label: "Soil pH", icon: FlaskConical },
  { key: "water", label: "Water", icon: Droplets },
  { key: "feeding", label: "Feeding", icon: Leaf },
  { key: "support", label: "Support", icon: Fence },
];

export function dayText(d: number) {
  if (d < 0) return `${-d} days before sowing`;
  if (d === 0) return "Sowing day";
  return d % 7 === 0 && d >= 14 ? `Week ${d / 7} (day ${d})` : `Day ${d}`;
}

export function StageStrip({ art, stages }: { art: CropProfile["art"] | null; stages: ProfileStage[] }) {
  const tr = useT();
  if (!stages.length) return null;
  return (
    <ol className="grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.min(stages.length, 7)}, minmax(0, 1fr))` }}>
      {stages.map((s, i) => (
        <li key={s.name + i} className="flex flex-col items-center text-center">
          <span className="flex min-h-[2.6rem] items-center rounded-2xl bg-forest-700 px-2 py-1 text-[0.7rem] font-semibold leading-tight text-white">{tr(s.name)}</span>
          <CropArt kind={art} stage={artStageFor(i, stages.length)} size={78} title={tr(s.name)} />
          {s.instructions && <span className="text-[0.72rem] leading-snug text-muted">{tr(s.instructions)}</span>}
        </li>
      ))}
    </ol>
  );
}

export function CropProfileCard({
  title,
  profile,
  stages,
  feeding,
  facts,
}: {
  title: string;
  profile: CropProfile;
  stages: ProfileStage[];
  feeding: ProfileFeed[];
  facts: { label: string; value: string }[];
}) {
  const tr = useT();
  return (
    <article className="overflow-hidden rounded-3xl border border-forest-100 bg-white shadow-sm">
      <header className="flex flex-wrap items-center gap-4 bg-gradient-to-r from-forest-50 to-[#fbf7e6] px-6 py-5">
        <CropArt kind={profile.art} stage={5} size={84} />
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-3xl font-semibold text-forest-900">{tr(title)}</h2>
          <p className="text-sm italic text-muted">{tr(profile.scientific)}</p>
          <p className="mt-1 text-sm">{tr(profile.summary)}</p>
        </div>
        <dl className="grid grid-cols-2 gap-x-5 gap-y-1 text-sm">
          {facts.map((f) => (
            <div key={f.label} className="contents">
              <dt className="text-muted">{tr(f.label)}</dt>
              <dd className="font-semibold">{tr(f.value)}</dd>
            </div>
          ))}
        </dl>
      </header>

      <section className="border-b border-line px-6 py-5" aria-label={tr("Growth stages")}>
        <h3 className="mb-3 font-display text-xl font-semibold text-forest-900">{tr("Growth stages")}</h3>
        <div className="overflow-x-auto"><div className="min-w-[640px]"><StageStrip art={profile.art} stages={stages} /></div></div>
        <p className="mt-2 text-xs text-muted">{tr("Days count from sowing. Timing varies with variety, season and your land.")}</p>
      </section>

      <section className="border-b border-line px-6 py-5" aria-label={tr("Key factors")}>
        <h3 className="mb-3 font-display text-xl font-semibold text-forest-900">{tr("Key factors")}</h3>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {FACTORS.map((f) => (
            <li key={f.key} className="rounded-2xl border border-forest-100 bg-forest-50/50 p-3 text-center">
              <f.icon aria-hidden="true" className="mx-auto h-7 w-7 text-forest-700" strokeWidth={1.6} />
              <p className="mt-1 text-sm font-semibold">{tr(f.label)}</p>
              <p className="text-xs text-muted">{tr(profile.factors[f.key])}</p>
            </li>
          ))}
        </ul>
      </section>

      <div className="grid gap-0 lg:grid-cols-3">
        <section className="border-b border-line px-6 py-5 lg:border-b-0 lg:border-r" aria-label={tr("Crop care tips")}>
          <h3 className="mb-2 font-display text-xl font-semibold text-forest-900">{tr("Crop care tips")}</h3>
          <ul className="space-y-1.5 text-sm">{profile.careTips.map((t) => <li key={t} className="flex gap-2"><Check aria-hidden="true" className="mt-0.5 h-4 w-4 flex-none text-forest-600" />{tr(t)}</li>)}</ul>
        </section>
        <section className="border-b border-line px-6 py-5 lg:border-b-0 lg:border-r" aria-label={tr("Common problems and solutions")}>
          <h3 className="mb-2 font-display text-xl font-semibold text-forest-900">{tr("Common problems")}</h3>
          <dl className="space-y-2 text-sm">{profile.problems.map((p) => <div key={p.problem}><dt className="font-semibold">{tr(p.problem)}</dt><dd className="text-muted">{tr(p.solution)}</dd></div>)}</dl>
        </section>
        <section className="px-6 py-5" aria-label={tr("Harvest tips")}>
          <h3 className="mb-2 font-display text-xl font-semibold text-forest-900">{tr("Harvest tips")}</h3>
          <ul className="space-y-1.5 text-sm">{profile.harvestTips.map((t) => <li key={t} className="flex gap-2"><Check aria-hidden="true" className="mt-0.5 h-4 w-4 flex-none text-forest-600" />{tr(t)}</li>)}</ul>
        </section>
      </div>

      {feeding.length > 0 && (
        <section className="border-t border-line px-6 py-5" aria-label={tr("Feeding plan")}>
          <h3 className="mb-2 font-display text-xl font-semibold text-forest-900">{tr("Feeding plan, nursery to harvest")}</h3>
          <ol className="relative space-y-3 border-l-2 border-forest-100 pl-5 text-sm">
            {feeding.map((f, i) => (
              <li key={i}>
                <span aria-hidden="true" className="absolute -left-[7px] mt-1.5 h-3 w-3 rounded-full bg-forest-500" />
                <p className="font-semibold">{tr(dayText(f.day))}{f.repeatEveryDays ? tr(", then every {0} days until day {1}", [f.repeatEveryDays, f.repeatUntilDay]) : ""} · {tr(f.stage)}</p>
                <p>{tr(f.feed)}</p>
                {f.how && <p className="text-muted">{tr(f.how)}</p>}
              </li>
            ))}
          </ol>
        </section>
      )}
    </article>
  );
}
