import { getT } from "@/i18n/server";
import Link from "next/link";
import { LanguageSwitch } from "@/components/LanguageSwitch";
import { redirect } from "next/navigation";
import { BookOpen, CalendarRange, CloudSun, Database, FlaskConical, GanttChart, ListChecks, Map, ShieldCheck, Sheet, Smartphone, Wheat, WifiOff } from "lucide-react";
import { Logo } from "@/components/Logo";
import { CropArt } from "@/components/CropArt";
import { GrowthScrubber } from "@/components/GrowthScrubber";
import { getCurrentUser } from "@/server/auth";
import type { ArtKind } from "@/domain/library";

const steps = [
  { n: "1", t: "Create your farm", d: "Name it, set its time zone, add your fields, blocks or greenhouses." },
  { n: "2", t: "Choose your crops", d: "Pick from the crop library or type your own — each with stages and a feeding plan." },
  { n: "3", t: "Plan the season", d: "Plantings with nursery, transplant and harvest dates, in successions." },
  { n: "4", t: "Follow today's work", d: "Tasks, the right instructions for each batch, and what's due this week." },
];

const features = [
  { icon: BookOpen, t: "Crop library", d: "23 crops, from tomato, okra and African eggplant to carrot, onion and basil — stages, care tips, problems, harvest tips." },
  { icon: GanttChart, t: "Season plan", d: "Every planting on a calendar bar from nursery to harvest, with succession planning." },
  { icon: ListChecks, t: "Tasks that plan themselves", d: "Sowing, transplanting, feeding and stage checks become dated tasks in one click." },
  { icon: FlaskConical, t: "Fertiliser records", d: "Your products and your rates; what went on each batch and block, with N, P and K added up per hectare." },
  { icon: Sheet, t: "Excel-style workbook", d: "Edit many rows at once, paste from Excel, import and export .xlsx." },
  { icon: Map, t: "Farm map", d: "Draw blocks by clicking or walking the corners with a phone; areas measured for you." },
  { icon: Wheat, t: "Harvests, sales & costs", d: "What came in, what sold, what it cost — and the margin per crop." },
  { icon: CloudSun, t: "Weather alerts", d: "Frost, heat, heavy rain and wind warnings at the limits you set." },
  { icon: Smartphone, t: "Field mode", d: "A phone view for workers that keeps working without signal." },
];

const art: ArtKind[] = ["lettuce", "okra", "tomato", "habanero", "aubergine"];

export default async function Home({ searchParams }: { searchParams: Promise<{ deleted?: string }> }) {
  const tr = await getT();
  if (await getCurrentUser()) redirect("/farms");
  const { deleted } = await searchParams;
  return (
    <div className="min-h-screen">
      <header className="relative z-10 mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
        <Logo />
        <nav className="flex items-center gap-2" aria-label={tr("Account")}>
          <LanguageSwitch />
          <Link href="/guide" className="btn btn-ghost hidden sm:inline-flex">{tr("Guide")}</Link>
          <Link href="/signin" className="btn btn-secondary hidden sm:inline-flex">{tr("Sign in")}</Link>
          <Link href="/signup" className="btn btn-primary">{tr("Create account")}</Link>
        </nav>
      </header>
      <main id="main">
        {deleted && <p role="status" className="mx-auto mb-2 max-w-6xl px-5 text-sm text-forest-800">{tr("Your account has been deleted.")}</p>}
        <section className="mx-auto grid max-w-6xl items-center gap-10 px-5 pb-16 pt-8 md:pt-16 lg:grid-cols-[1.1fr_1fr]">
          <div>
            <p className="chip mb-5">{tr("Farm planning & records")}</p>
            <h1 className="font-display text-4xl font-semibold leading-[1.08] tracking-[-0.03em] text-ink md:text-6xl">{tr("Run the plantation")}<br /><span className="accent-line">{tr("from one clear plan.")}</span></h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-muted">{tr("Crops, plantings, tasks, harvests and money in one place — with your own instructions for every growing stage, so the whole team knows what to do today.")}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/signup" className="btn btn-primary btn-lg">{tr("Create your account")}</Link>
              <Link href="/signin" className="btn btn-secondary btn-lg">{tr("Sign in")}</Link>
            </div>
            <p className="mt-4 text-sm text-muted">{tr("Starts empty — no sample data in your account. Everything stays on your own Kyra.")}</p>
          </div>
          <div aria-hidden="true" className="hero-stage hidden md:block">
            <div className="hero-disc" />
            <svg className="hero-thread" viewBox="0 0 560 580" preserveAspectRatio="none">
              <path d="M 60 120 C 120 20, 330 10, 420 60" stroke="#1f5749" />
              <path d="M 90 470 C 170 560, 330 560, 440 480" stroke="#c25a33" />
            </svg>

            <div className="float-card w-[200px] p-3.5" style={{ left: 0, top: 40, animationDelay: "0.25s, 1s" }}>
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-peach"><CropArt kind="tomato" stage={4} size={34} /></span>
                <div>
                  <p className="font-display text-[15px] font-semibold text-clay">{tr("Tomato")}</p>
                  <p className="text-[11px] text-muted">{tr("Solanaceae · Roma")}</p>
                </div>
              </div>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                <span className="chip">{tr("4 plantings")}</span><span className="chip chip-warn">{tr("1.4 kg seed")}</span>
              </div>
            </div>

            <div className="float-card right-0 top-0 w-[220px] p-3.5" style={{ animationDelay: "0.4s, 1.5s" }}>
              <div className="flex items-center justify-between">
                <p className="text-[13px] font-semibold text-forest-900">{tr("Lettuce mix")}</p>
                <span className="chip" style={{ background: "#1f5749", color: "#fff", borderColor: "#1f5749" }}>{tr("Harvesting")}</span>
              </div>
              <ul className="mt-2 space-y-1 text-[11px] text-forest-900">
                <li className="flex items-center gap-1.5"><span className="dot bg-olive" />{tr("Direct sown May 3")}</li>
                <li className="flex items-center gap-1.5"><span className="dot bg-olive" />{tr("Harvest began Jun 12")}</li>
                <li className="flex items-center gap-1.5 text-muted"><span className="dot bg-line" />{tr("Ends around Jul 8")}</li>
              </ul>
              <div className="mt-2.5 h-1.5 rounded-full bg-cream-200"><div className="track-fill bar-x h-full rounded-full" style={{ width: "62%", animationDelay: "0.9s" }} /></div>
            </div>

            <div className="hero-main mx-auto mt-[90px] w-[360px]">
              <div className="glass-well flex items-end justify-between gap-1 px-3 pt-4">
                {art.map((k, i) => <CropArt key={k} kind={k} stage={[1, 2, 3, 4, 5][i]} size={62} />)}
              </div>
              <div className="mt-4 space-y-2.5 text-[11px]">
                {[
                  ["TOM-01 · Tomato", [["#e9c46a", 18], ["#a9bfa0", 22], ["#698743", 22], ["#c25a33", 26]]],
                  ["LET-03 · Lettuce", [["#e9c46a", 10], ["#8aa878", 18], ["#c25a33", 10]]],
                  ["OKR-02 · Okra", [["#a9bfa0", 14], ["#1f5749", 14], ["#c25a33", 30]]],
                ].map(([name, segs], row) => (
                  <div key={row as number} className="flex items-center gap-3">
                    <span className="w-24 flex-none font-semibold text-forest-900">{tr(name as string)}</span>
                    <div className="season-track relative h-3 flex-1 rounded-full">
                      {(() => { let left = row * 12; return (segs as [string, number][]).map(([c, w], j) => { const el = <span key={j} className="season-seg bar-x absolute top-0 h-full" style={{ left: `${left}%`, width: `${w}%`, ["--seg" as string]: c, animationDelay: `${600 + row * 120 + j * 80}ms` }} />; left += w; return el; }); })()}
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-4 grid grid-cols-3 gap-2 text-center text-[11px]">
                {[["Today", "4 tasks"], ["Feeding", "2 this week"], ["Harvest", "from 25 Sep"]].map(([a, b]) => (
                  <div key={a} className="rounded-xl bg-paper p-2"><p className="count-up font-display text-base font-semibold text-ink">{tr(a)}</p><p className="text-muted">{tr(b)}</p></div>
                ))}
              </div>
            </div>

            <div className="float-card bottom-0 right-0 w-[230px] p-3.5" style={{ animationDelay: "0.55s, 2s" }}>
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-peach"><CropArt kind="tomato" stage={2} size={28} /></span>
                <div>
                  <p className="text-[12.5px] font-semibold text-forest-900">{tr("Transplant tomatoes · A2")}</p>
                  <p className="text-[11px] text-muted">{tr("Mon 20 Jun · 3 beds")}</p>
                </div>
              </div>
              <div className="mt-2.5 flex items-center gap-2 border-t border-line pt-2.5 text-[11px]">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-forest-50 text-[10px] font-bold text-forest-800">{tr("CB")}</span>
                <span className="text-forest-900">{tr("Catherine Berger")}</span>
                <span className="ml-auto chip">{tr("Due today")}</span>
              </div>
            </div>

            <div className="float-card bottom-2 left-0 w-[160px] p-3" style={{ animationDelay: "0.7s, 2.5s" }}>
              <div className="flex items-center gap-2">
                <span className="flex h-9 w-9 flex-col items-center justify-center rounded-lg bg-forest-700 text-white"><span className="text-[8px] font-semibold uppercase leading-none">{tr("Jun")}</span><span className="text-[13px] font-bold leading-tight">20</span></span>
                <p className="text-[11px] font-semibold text-forest-900">{tr("This week on the farm")}</p>
              </div>
              <ul className="mt-2 space-y-0.5 text-[10.5px] text-muted">
                <li>{tr("· 2 feeds due")}</li><li>{tr("· Harvest lettuce L3")}</li>
              </ul>
            </div>
          </div>
        </section>

        <section className="border-y border-line bg-white">
          <div className="mx-auto grid max-w-6xl gap-6 px-5 py-14 md:grid-cols-4">
            {steps.map((s) => (
              <div key={s.n}>
                <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-full bg-forest-700 font-semibold text-white">{tr(s.n)}</div>
                <h2 className="font-semibold text-forest-900">{tr(s.t)}</h2>
                <p className="mt-1 text-sm leading-relaxed text-muted">{tr(s.d)}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="mx-auto grid max-w-6xl items-center gap-8 px-5 py-16 lg:grid-cols-[1fr_1.2fr]" aria-labelledby="grow">
          <div>
            <h2 id="grow" className="font-display text-3xl font-semibold text-forest-900">{tr("Every batch, stage by stage")}</h2>
            <p className="mt-3 max-w-md leading-relaxed text-muted">{tr("Drag the slider to watch a crop grow. Kyra follows each planting from sprout to harvest, so everyone sees where it is and what it needs next.")}</p>
          </div>
          <GrowthScrubber />
        </section>

        <section className="mx-auto max-w-6xl px-5 py-16" aria-labelledby="features">
          <h2 id="features" className="font-display text-3xl font-semibold text-forest-900">{tr("Everything the farm needs, nothing it doesn't")}</h2>
          <ul className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {features.map((f) => (
              <li key={f.t} className="card p-5">
                <f.icon aria-hidden="true" className="h-6 w-6 text-forest-700" strokeWidth={1.7} />
                <h3 className="mt-3 font-semibold text-forest-900">{tr(f.t)}</h3>
                <p className="mt-1 text-sm leading-relaxed text-muted">{tr(f.d)}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="bg-forest-800 text-forest-50">
          <div className="mx-auto grid max-w-6xl gap-8 px-5 py-14 md:grid-cols-3">
            {[
              { icon: Database, t: "Your records are yours", d: "Download Excel or a full backup at any time, and restore it on any Kyra." },
              { icon: WifiOff, t: "Works in the field", d: "Field mode keeps tasks, harvests and notes on the phone until there's signal." },
              { icon: ShieldCheck, t: "Private by design", d: "Each farm is sealed off from every other. Roles decide who sees and changes what." },
            ].map((x) => (
              <div key={x.t}>
                <x.icon aria-hidden="true" className="h-6 w-6 text-wheat" strokeWidth={1.7} />
                <h2 className="mt-3 font-semibold text-white">{tr(x.t)}</h2>
                <p className="mt-1 text-sm leading-relaxed text-forest-100">{tr(x.d)}</p>
              </div>
            ))}
          </div>
        </section>

        <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-8 text-sm text-muted">
          <span className="inline-flex items-center gap-2"><CalendarRange className="h-4 w-4" aria-hidden="true" />{" "}{tr("Kyra farm planner")}</span>
          <span>{tr("New here? Read the")}{" "}<Link href="/guide" className="font-semibold text-forest-700 underline">{tr("farmer's guide")}</Link>.
          </span>
        </footer>
      </main>
    </div>
  );
}
