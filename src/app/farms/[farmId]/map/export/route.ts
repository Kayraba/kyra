import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth";
import { getDb } from "@/server/db";
import { exportGeoJson } from "@/server/planning";
import { AppError } from "@/server/errors";

export async function GET(_: Request, { params }: { params: Promise<{ farmId: string }> }) {
  const { farmId } = await params;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  try {
    const fc = await exportGeoJson(await getDb(), user.id, farmId);
    return new NextResponse(JSON.stringify(fc, null, 2), {
      headers: { "Content-Type": "application/geo+json", "Content-Disposition": `attachment; filename="kyra-blocks.geojson"`, "Cache-Control": "no-store" },
    });
  } catch (e) {
    return NextResponse.json({ error: "Not found." }, { status: e instanceof AppError && e.code === "forbidden" ? 403 : 404 });
  }
}
