import { getT } from "@/i18n/server";
import type { Metadata } from "next";
import { loadFarm } from "@/server/page";
import { FieldApp } from "@/components/FieldApp";

export async function generateMetadata(): Promise<Metadata> {
  const tr = await getT();
  return { title: tr("Field mode") };
}

// Deliberately contains no farm data in the HTML: the page may be cached on the phone for offline use.
export default async function Field({ params }: { params: Promise<{ farmId: string }> }) {
  const tr = await getT();
  const { farmId } = await params;
  const { user } = await loadFarm(farmId);
  return (
    <div>
      <h1 className="sr-only">{tr("Field mode")}</h1>
      <p className="mx-auto mb-4 max-w-xl text-sm text-muted">{tr("For phones in the field. Works without signal once opened: tick off tasks, record harvests, fertiliser applications and notes, and they are sent when you're back online. Tip: use your browser's \"Add to Home screen\".")}</p>
      <FieldApp farmId={farmId} userId={user.id} />
    </div>
  );
}
