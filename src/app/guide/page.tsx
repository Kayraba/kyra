import { getT, useT } from "@/i18n/server";
import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/Logo";
import { GuideSearch } from "@/components/GuideSearch";
import { GUIDE } from "@/domain/guide";

export async function generateMetadata(): Promise<Metadata> {
  const tr = await getT();
  return { title: tr("Farmer's guide") };
}

export default function Guide() {
  const tr = useT();
  return (
    <div>
      <header className="border-b border-line bg-paper/90">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5">
          <Logo />
          <Link href="/farms" className="btn btn-secondary btn-sm">{tr("Back to Kyra")}</Link>
        </div>
      </header>
      <main id="main" className="mx-auto max-w-6xl px-5 py-10">
        <h1 className="font-display text-4xl font-semibold text-forest-900">{tr("Farmer's guide")}</h1>
        <p className="mb-8 mt-2 max-w-2xl text-muted">{tr("How to do everything in Kyra, step by step. Search for a word or pick a topic.")}</p>
        <GuideSearch sections={GUIDE} />
      </main>
    </div>
  );
}
