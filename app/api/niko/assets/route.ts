import { jsonError, jsonOk } from "@/lib/api";
import { prisma } from "@/lib/db";
import { publicAsset } from "@/lib/niko/assets";
import { guardNikoMutation, loadNikoWorkspace } from "@/lib/niko/http";
import { checkNikoPrompt } from "@/lib/niko/safety";
import { deleteObject } from "@/lib/niko/storage";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const loaded = await loadNikoWorkspace();
  if (loaded.error || !loaded.workspace) return loaded.error!;
  const workspace = loaded.workspace;
  const url = new URL(request.url);
  const kind = url.searchParams.get("kind") || "";
  const source = url.searchParams.get("source") || "";
  const favorite = url.searchParams.get("favorite") === "1";
  const assets = await prisma.nikoAsset.findMany({
    where: {
      workspaceId: workspace.id,
      ...(kind ? { kind } : {}),
      ...(favorite ? { favorite: true } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  const mapped = assets.map(publicAsset).filter((asset) => (source ? asset.source === source : true));
  return jsonOk({ assets: mapped });
}

export async function PATCH(request: Request) {
  const guard = await guardNikoMutation(request, "assets", 40);
  if (guard.error || !guard.workspace) return guard.error!;
  const body = (await request.json().catch(() => ({}))) as {
    id?: string;
    filename?: string;
    favorite?: boolean;
    chatId?: string | null;
  };
  if (!body.id) return jsonError("Missing file id.");
  const existing = await prisma.nikoAsset.findFirst({
    where: { id: body.id, workspaceId: guard.workspace.id },
  });
  if (!existing) return jsonError("File not found.", 404);
  if (body.filename !== undefined) {
    const safety = checkNikoPrompt(body.filename, 180);
    if (!safety.ok) return jsonError("Please choose a different file name.");
  }
  const asset = await prisma.nikoAsset.update({
    where: { id: existing.id },
    data: {
      filename: body.filename !== undefined ? body.filename.slice(0, 120) : undefined,
      favorite: typeof body.favorite === "boolean" ? body.favorite : undefined,
      chatId: body.chatId === undefined ? undefined : body.chatId,
    },
  });
  return jsonOk({ asset: publicAsset(asset) });
}

export async function DELETE(request: Request) {
  const guard = await guardNikoMutation(request, "assets", 30);
  if (guard.error || !guard.workspace) return guard.error!;
  const id = new URL(request.url).searchParams.get("id");
  if (!id) return jsonError("Missing file id.");
  const existing = await prisma.nikoAsset.findFirst({
    where: { id, workspaceId: guard.workspace.id },
  });
  if (!existing) return jsonError("File not found.", 404);
  await prisma.nikoAsset.delete({ where: { id: existing.id } });
  await deleteObject(existing.storageKey).catch(() => undefined);
  return jsonOk({ deleted: true });
}
