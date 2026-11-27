import { getCurrentUser } from "@/server/auth";
import { getDb } from "@/server/db";
import { getLogPhoto } from "@/server/operations";

// The photo attached to a field-log note. Members of the farm only; never cached by shared proxies.
export async function GET(_: Request, { params }: { params: Promise<{ farmId: string; logId: string }> }) {
  const { farmId, logId } = await params;
  const user = await getCurrentUser();
  if (!user) return new Response("Please sign in.", { status: 401 });
  try {
    const { bytes, mime } = await getLogPhoto(await getDb(), user.id, farmId, logId);
    return new Response(Buffer.from(bytes), { headers: { "Content-Type": mime, "Cache-Control": "private, max-age=86400", "Content-Disposition": "inline", "X-Content-Type-Options": "nosniff" } });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
