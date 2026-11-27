import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth";
import { getDb } from "@/server/db";
import { loadWorkbook } from "@/server/workbook";
import { getAccess } from "@/server/farms";
import { exportWorkbook } from "@/server/excel";

export async function GET(_: Request, { params }: { params: Promise<{ farmId: string }> }) {
  const { farmId } = await params;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  const db = await getDb();
  const access = await getAccess(db, user.id, farmId);
  if (!access) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const data = await loadWorkbook(db, user.id, farmId);
  const buf = await exportWorkbook(data, access.farm.name);
  const safe = access.farm.name.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-") || "farm";
  const date = new Date().toISOString().slice(0, 10);
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="kyra-${safe}-${date}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
