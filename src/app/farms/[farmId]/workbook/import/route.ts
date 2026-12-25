import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth";
import { getDb } from "@/server/db";
import { assertCan } from "@/server/farms";
import { parseImport } from "@/server/excel";
import { AppError, userMessage } from "@/server/errors";

// Parses an uploaded file into rows for review. Saves nothing.
export async function POST(req: Request, { params }: { params: Promise<{ farmId: string }> }) {
  const { farmId } = await params;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  try {
    await assertCan(await getDb(), user.id, farmId, "records.edit");
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return NextResponse.json({ error: "No file was uploaded." }, { status: 400 });
    const result = await parseImport({ name: file.name, bytes: await file.arrayBuffer() });
    return NextResponse.json(result);
  } catch (e) {
    const status = e instanceof AppError ? (e.code === "forbidden" ? 403 : e.code === "not_found" ? 404 : 400) : 500;
    return NextResponse.json({ error: userMessage(e) }, { status });
  }
}
