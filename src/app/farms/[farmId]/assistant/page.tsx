import { getT } from "@/i18n/server";
import type { Metadata } from "next";
import { loadFarm } from "@/server/page";
import { assistantConfigured, assistantModel } from "@/server/assistant";
import { can } from "@/domain/permissions";
import { Hint, PageHeader } from "@/components/ui";
import { Chat } from "@/components/Chat";
import { PhotoCheck } from "@/components/PhotoCheck";
import { farmOptions } from "@/server/options";
import { todayIn } from "@/domain/dates";

export async function generateMetadata(): Promise<Metadata> {
  const tr = await getT();
  return { title: tr("Assistant") };
}

export default async function Assistant({ params }: { params: Promise<{ farmId: string }> }) {
  const tr = await getT();
  const { farmId } = await params;
  const { role, db, farm } = await loadFarm(farmId);
  const ready = assistantConfigured();
  const opts = await farmOptions(db, farmId);
  const photoOn = farm.settings?.photoChecks !== false;
  return (
    <div className="max-w-4xl">
      <PageHeader title={tr("Assistant")} guide="assistant" description={tr("Ask about your own farm records in plain language.")} />
      {!can(role, "assistant.use") ? (
        <p className="card p-6 text-sm text-muted">{tr("Viewers can't use the assistant.")}</p>
      ) : !ready ? (
        <div className="card p-6">
          <h2 className="font-semibold">{tr("The assistant is not switched on yet")}</h2>
          <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-muted">
            <li>{tr("Get a Gemini API key at")}{" "}<span className="font-mono">{tr("aistudio.google.com/app/apikey")}</span>.</li>
            <li>{tr("Open the")}{" "}<span className="font-mono">{tr(".env.local")}</span>{" "}{tr("file in the Kyra folder and set")}{" "}<span className="font-mono">{tr("GEMINI_API_KEY=your-key")}</span>.</li>
            <li>{tr("Restart Kyra. Everything else works without it.")}</li>
          </ol>
        </div>
      ) : (
        <>
          <Chat farmId={farmId} />
          <div className="mt-4 space-y-2">
            <Hint>{tr("It only reads your records and cannot change anything. It is told not to invent figures and to say when your records don't have the answer — but always double-check before acting.")}</Hint>
            <Hint>{tr("For pests, diseases or spraying it will not diagnose or give doses; it will tell you to ask the owner or a qualified agronomist.")}</Hint>
            <Hint>{tr("Your question and a summary of this farm's records are sent to Google (")}{tr(assistantModel())}{tr(") to answer. Conversations are not stored by Kyra. Sales and costs are never included.")}</Hint>
          </div>
          <section className="mt-10" aria-labelledby="photo">
            <h2 id="photo" className="font-display text-2xl font-semibold text-forest-900">{tr("Photo check")}</h2>
            <p className="mb-4 mt-1 text-sm text-muted">{tr("Take a photo of a plant that looks wrong. Gemini describes what it sees, lists possible causes with how sure it is, and what to check next. It does not diagnose and never suggests chemicals or doses — the owner decides.")}</p>
            <div className="card p-5">
              {photoOn ? <PhotoCheck farmId={farmId} batches={opts.batches} today={todayIn(farm.timezone)} /> : <p className="text-sm text-muted">{tr("Photo checks are switched off for this farm (Team & settings).")}</p>}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
