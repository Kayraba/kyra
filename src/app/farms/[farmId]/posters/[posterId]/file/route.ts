import { getCurrentUser } from "@/server/auth";
import { getDb } from "@/server/db";
import { getPosterFile } from "@/server/posters";
import { downloadName } from "@/domain/posters";

// The poster file itself. Members of the farm only; ?download=1 saves it instead of opening it.
// next.config.ts lets Kyra's own pages show this in a frame (for the PDF preview and printing).
export async function GET(req: Request, { params }: { params: Promise<{ farmId: string; posterId: string }> }) {
  const { farmId, posterId } = await params;
  const user = await getCurrentUser();
  if (!user) return new Response("Please sign in.", { status: 401 });
  try {
    const { bytes, mime, title } = await getPosterFile(await getDb(), user.id, farmId, posterId);
    const name = downloadName(title, mime);
    const download = new URL(req.url).searchParams.get("download") === "1";
    return new Response(Buffer.from(bytes), {
      headers: {
        "Content-Type": mime,
        "Content-Length": String(bytes.byteLength),
        "Cache-Control": "private, max-age=3600",
        "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${name}"`,
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
