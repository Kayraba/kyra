import { getT } from "@/i18n/server";
import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/server/auth";
import { getDb } from "@/server/db";
import { listFarms } from "@/server/farms";
import { AppHeader } from "@/components/AppHeader";
import { EmptyState, Hint, PageHeader } from "@/components/ui";
import { RestoreFarm } from "@/components/DataControls";

export async function generateMetadata(): Promise<Metadata> {
  const tr = await getT();
  return { title: tr("Your farms") };
}

export default async function Farms({ searchParams }: { searchParams: Promise<{ welcome?: string }> }) {
  const tr = await getT();
  const user = await requireUser();
  const farms = await listFarms(await getDb(), user.id);
  const { welcome } = await searchParams;
  return (
    <>
      <AppHeader user={user} />
      <main id="main" className="mx-auto max-w-5xl px-5 py-10">
        {welcome && (
          <div role="status" className="mb-6 rounded-2xl border border-forest-100 bg-forest-50 p-5">
            <p className="font-semibold text-forest-900">{tr("Welcome to Kyra,")}{" "}{tr(user.name.split(" ")[0])}{tr("! Your account is ready.")}</p>
            <p className="mt-1 text-sm text-forest-800">{tr("It's completely empty — nothing is filled in for you. Start by creating your farm below.")}</p>
          </div>
        )}
        <PageHeader
          title={tr("Your farms")}
          description={tr("Most people only need one farm.")}
          actions={farms.length ? <Link href="/farms/new" className="btn btn-primary">{tr("+ New farm")}</Link> : undefined}
        />
        {farms.length === 0 ? (
          <EmptyState
            title={tr("Create your first farm")}
            action={<Link href="/farms/new" className="btn btn-primary btn-lg">{tr("Create my farm")}</Link>}
          >
            <p>{tr("Step 1 of 4. You'll give it a name and time zone. After that, Kyra walks you through adding blocks, crops and your first planting batch.")}</p>
            <p className="mt-2">{tr("Were you invited to someone else's farm? Open the invite link they sent you.")}</p>
          </EmptyState>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2">
            {farms.map((f) => (
              <li key={f.id}>
                <Link href={`/farms/${f.id}`} className="card block p-6 transition hover:border-forest-200 hover:shadow-md">
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="font-display text-xl font-semibold text-forest-900">{tr(f.name)}</h2>
                    <span className="chip first-letter:uppercase">{tr(f.role)}</span>
                  </div>
                  <p className="mt-1 text-sm text-muted">{f.location || tr(f.timezone)}</p>
                  <p className="mt-4 text-sm text-ink">
                    {tr("{0} planting batch{1}", [f.batches, f.batches === 1 ? "" : "es"])} · {f.members}{" "}{tr("member")}{f.members === 1 ? "" : "s"}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <details className="card mt-8 p-5">
          <summary className="cursor-pointer font-semibold">{tr("Restore a farm from a backup")}</summary>
          <p className="mb-4 mt-2 text-sm text-muted">{tr("Upload a full backup (.json) downloaded from Team & settings. It becomes a new farm with you as owner; nothing existing is changed. Use this to move a farm from one Kyra to another, e.g. from this computer to an online Kyra.")}</p>
          <RestoreFarm />
        </details>
        <div className="mt-8">
          <Hint>{tr("Everything is saved to your account on the server. Sign in from any browser that can reach this Kyra to see the same records.")}</Hint>
        </div>
      </main>
    </>
  );
}
