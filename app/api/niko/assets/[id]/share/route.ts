import { jsonError, jsonOk } from "@/lib/api";
import { prisma } from "@/lib/db";
import { randomToken } from "@/lib/security";
import { guardNikoMutation } from "@/lib/niko/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const guard = await guardNikoMutation(request, "share", 20);
  if (guard.error || !guard.workspace) return guard.error!;
  const asset = await prisma.nikoAsset.findFirst({
    where: { id, workspaceId: guard.workspace.id },
  });
  if (!asset) return jsonError("File not found.", 404);
  const shareToken = asset.shareToken || randomToken(16);
  if (!asset.shareToken) {
    await prisma.nikoAsset.update({ where: { id: asset.id }, data: { shareToken } });
  }
  return jsonOk({ sharePath: `/api/niko/share/${shareToken}` });
}
