"use client";
import { useT } from "@/i18n/client";
import { useMemo, useState } from "react";
import type { GuideSection } from "@/domain/guide";

export function GuideSearch({ sections }: { sections: GuideSection[] }) {
  const tr = useT();
  const [q, setQ] = useState("");
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return sections;
    const words = t.split(/\s+/);
    return sections.filter((s) => {
      const hay = `${s.title} ${s.body.join(" ")}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [q, sections]);
  return (
    <div className="grid gap-8 lg:grid-cols-[240px_1fr]">
      <nav aria-label={tr("Guide contents")} className="lg:sticky lg:top-24 lg:self-start">
        <ul className="space-y-1 text-sm">
          {sections.map((s) => <li key={s.id}><a className="block rounded-lg px-2 py-1 text-forest-700 hover:bg-white" href={`#${s.id}`}>{tr(s.title)}</a></li>)}
        </ul>
      </nav>
      <div>
        <label htmlFor="guide-q" className="label">{tr("Search the guide")}</label>
        <input id="guide-q" className="input mb-6" type="search" placeholder={tr("e.g. paste, import, password, stage")} value={q} onChange={(e) => setQ(e.target.value)} />
        {shown.length === 0 && <p className="text-muted">{tr("No matches. Try a different word.")}</p>}
        <div className="space-y-5">
          {shown.map((s) => (
            <section key={s.id} id={s.id} className="card scroll-mt-24 p-6">
              <h2 className="font-display text-xl font-semibold text-forest-900">{tr(s.title)}</h2>
              <div className="mt-3 space-y-2 text-[0.95rem] leading-relaxed">
                {s.body.map((p, i) => <p key={i}>{tr(p)}</p>)}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
