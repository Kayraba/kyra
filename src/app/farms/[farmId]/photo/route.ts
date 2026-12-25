import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth";
import { getDb } from "@/server/db";
import { checkPhoto, PHOTO_MAX_BYTES } from "@/server/photo";
import { AppError, userMessage } from "@/server/errors";

// Photo is held in memory only for the request; it is not saved by Kyra.
export async function POST(req: Request, { params }: { params: Promise<{ farmId: string }> }) {
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!origin || !host || new URL(origin).host !== host) return NextResponse.json({ error: "Bad origin." }, { status: 403 });
  const { farmId } = await params;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  if (Number(req.headers.get("content-length") ?? 0) > PHOTO_MAX_BYTES + 100_000) return NextResponse.json({ error: "The photo is too large." }, { status: 413 });
  try {
    const form = await req.formData();
    const file = form.get("photo");
    if (!(file instanceof File)) return NextResponse.json({ error: "No photo was sent." }, { status: 400 });
    if (form.get("consent") !== "yes") return NextResponse.json({ error: "Please tick the box to agree to sending the photo to Google." }, { status: 400 });
    const answer = await checkPhoto(await getDb(), user.id, farmId, {
      bytes: await file.arrayBuffer(),
      mime: file.type,
      note: String(form.get("note") ?? ""),
      plantingId: String(form.get("plantingId") ?? ""),
    });
    return NextResponse.json({ answer });
  } catch (e) {
    const status = e instanceof AppError ? (e.code === "forbidden" ? 403 : e.code === "rate_limited" ? 429 : 400) : 500;
    return NextResponse.json({ error: userMessage(e) }, { status });
  }
}
