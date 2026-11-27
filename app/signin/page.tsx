import { getT } from "@/i18n/server";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/AuthShell";
import { SignInForm } from "@/components/AuthForms";
import { getCurrentUser } from "@/server/auth";

export async function generateMetadata(): Promise<Metadata> {
  const tr = await getT();
  return { title: tr("Sign in") };
}

export default async function SignIn({ searchParams }: { searchParams: Promise<{ next?: string; signedout?: string }> }) {
  const tr = await getT();
  const sp = await searchParams;
  if (await getCurrentUser()) redirect(sp.next?.startsWith("/") ? sp.next : "/farms");
  return (
    <AuthShell title={tr("Sign in")} subtitle={tr("Welcome back. Your farms and records are waiting where you left them.")}>
      {sp.signedout && (
        <p role="status" className="mb-4 rounded-xl border border-forest-100 bg-forest-50 px-4 py-3 text-sm text-forest-800">{tr("You're signed out. Your records are saved.")}</p>
      )}
      {process.env.KYRA_DEMO === "true" && (
        <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
          <p className="font-semibold">{tr("Demo login")}</p>
          <p className="mt-1">{tr("Owner:")}{" "}<span className="font-mono">{tr("demo@kyra.demo")}</span>{" "}{tr("· password")}{" "}<span className="font-mono">{tr("demo-farm-2026")}</span></p>
          <p>{tr("Worker view:")}{" "}<span className="font-mono">{tr("worker@kyra.demo")}</span>{" "}{tr("· same password")}</p>
        </div>
      )}
      <SignInForm next={sp.next} />
    </AuthShell>
  );
}
