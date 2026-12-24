import { jsonError } from "@/lib/api";
import { prisma } from "@/lib/db";
import { getObject } from "@/lib/niko/storage";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(_: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const asset = await prisma.nikoAsset.findUnique({ where: { shareToken: token } });
  if (!asset) return jsonError("Shared file not found.", 404);
  const body = await getObject(asset.storageKey);
  return new Response(new Uint8Array(body), {
    headers: {
      "Content-Type": asset.mimeType,
      "Cache-Control": "private, max-age=300",
      "Content-Disposition": `inline; filename="${asset.filename.replace(/"/g, "")}"`,
    },
  });
}
