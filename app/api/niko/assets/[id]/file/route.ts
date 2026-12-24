import { jsonError } from "@/lib/api";
import { prisma } from "@/lib/db";
import { getObject } from "@/lib/niko/storage";
import { requireNikoWorkspace } from "@/lib/niko/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const workspace = await requireNikoWorkspace();
  const asset = await prisma.nikoAsset.findFirst({ where: { id, workspaceId: workspace.id } });
  if (!asset) return jsonError("File not found.", 404);
  const body = await getObject(asset.storageKey);
  const download = new URL(request.url).searchParams.get("download") === "1";
  return new Response(new Uint8Array(body), {
    headers: {
      "Content-Type": asset.mimeType,
      "Cache-Control": "private, no-store",
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${asset.filename.replace(/"/g, "")}"`,
    },
  });
}
