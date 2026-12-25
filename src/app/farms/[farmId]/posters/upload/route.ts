import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth";
import { getDb } from "@/server/db";
import { addPoster } from "@/server/posters";
import { AppError, userMessage } from "@/server/errors";
import { POSTER_MAX_BYTES } from "@/domain/posters";

// Adds a poster (PDF or picture). A route rather than a server action, so a 5 MB file fits.
export async function POST(req: Request, { params }: { params: Promise<{ farmId: string }> }) {
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!origin || !host || new URL(origin).host !== host) return NextResponse.json({ error: "Bad origin." }, { status: 403 });
  const { farmId } = await params;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  if (Number(req.headers.get("content-length") ?? 0) > POSTER_MAX_BYTES + 100_000) return NextResponse.json({ error: "The file is larger than 5 MB." }, { status: 413 });
  try {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return NextResponse.json({ error: "No file was sent." }, { status: 400 });
    const id = await addPoster(await getDb(), user.id, farmId, {
      bytes: new Uint8Array(await file.arrayBuffer()),
      title: String(form.get("title") ?? ""),
      fileName: file.name,
      paper: String(form.get("paper") ?? ""),
    });
    return NextResponse.json({ id });
  } catch (e) {
    const status = e instanceof AppError ? (e.code === "forbidden" ? 403 : e.code === "not_found" ? 404 : 400) : 500;
    return NextResponse.json({ error: userMessage(e) }, { status });
  }
}
