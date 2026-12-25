import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth";
import { getDb } from "@/server/db";
import { exportFarm } from "@/server/backup";
import { AppError } from "@/server/errors";

export async function GET(_: Request, { params }: { params: Promise<{ farmId: string }> }) {
  const { farmId } = await params;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  try {
    const data = await exportFarm(await getDb(), user.id, farmId);
    const safe = String(data.farm.name ?? "farm").replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-") || "farm";
    return new NextResponse(JSON.stringify(data), {
      headers: {
        "Content-Type": "application/json",
        "Content-Disposition": `attachment; filename="kyra-backup-${safe}-${new Date().toISOString().slice(0, 10)}.json"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    return NextResponse.json({ error: "Not allowed." }, { status: e instanceof AppError && e.code === "forbidden" ? 403 : 404 });
  }
}
