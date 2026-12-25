import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth";
import { getDb } from "@/server/db";
import { fieldSnapshot } from "@/server/field";
import { AppError, userMessage } from "@/server/errors";

export async function GET(_: Request, { params }: { params: Promise<{ farmId: string }> }) {
  const { farmId } = await params;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "signed_out" }, { status: 401 });
  try {
    return NextResponse.json(await fieldSnapshot(await getDb(), user.id, farmId), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return NextResponse.json({ error: userMessage(e) }, { status: e instanceof AppError && e.code === "not_found" ? 404 : 403 });
  }
}
