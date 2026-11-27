import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth";
import { getDb } from "@/server/db";
import { restoreFarm } from "@/server/backup";
import { AppError, userMessage } from "@/server/errors";

const MAX = 50 * 1024 * 1024;

export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!origin || !host || new URL(origin).host !== host) return NextResponse.json({ error: "Bad origin." }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  if (Number(req.headers.get("content-length") ?? 0) > MAX) return NextResponse.json({ error: "The file is larger than 50 MB." }, { status: 413 });
  try {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return NextResponse.json({ error: "Choose a backup file." }, { status: 400 });
    let json: unknown;
    try {
      json = JSON.parse(await file.text());
    } catch {
      return NextResponse.json({ error: "That file is not a Kyra backup (not valid JSON)." }, { status: 400 });
    }
    const r = await restoreFarm(await getDb(), user.id, json, String(form.get("name") ?? ""));
    return NextResponse.json(r);
  } catch (e) {
    return NextResponse.json({ error: userMessage(e) }, { status: e instanceof AppError ? 400 : 500 });
  }
}
