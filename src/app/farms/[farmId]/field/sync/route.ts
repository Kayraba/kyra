import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth";
import { getDb } from "@/server/db";
import { applyMutations } from "@/server/field";
import { AppError, userMessage } from "@/server/errors";

export async function POST(req: Request, { params }: { params: Promise<{ farmId: string }> }) {
  // Only accept requests from Kyra's own pages (CSRF defence in addition to SameSite cookies).
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!origin || !host || new URL(origin).host !== host) return NextResponse.json({ error: "Bad origin." }, { status: 403 });
  const { farmId } = await params;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "signed_out" }, { status: 401 });
  const text = await req.text();
  if (text.length > 1_000_000) return NextResponse.json({ error: "Too large." }, { status: 413 });
  let body: { mutations?: unknown };
  try {
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  try {
    const results = await applyMutations(await getDb(), user.id, farmId, body.mutations);
    return NextResponse.json({ results });
  } catch (e) {
    return NextResponse.json({ error: userMessage(e) }, { status: e instanceof AppError && e.code === "not_found" ? 404 : 400 });
  }
}
