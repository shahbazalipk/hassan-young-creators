import { jsonOk } from "@/lib/api";
import { prisma } from "@/lib/db";
import { publicAsset } from "@/lib/niko/assets";
import { requireNikoWorkspace } from "@/lib/niko/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const workspace = await requireNikoWorkspace();
  const kind = new URL(request.url).searchParams.get("kind") || "";
  const assets = await prisma.nikoAsset.findMany({
    where: {
      workspaceId: workspace.id,
      ...(kind ? { kind } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 120,
  });
  return jsonOk({ assets: assets.map(publicAsset) });
}
