import { jsonError, jsonOk } from "@/lib/api";
import { prisma } from "@/lib/db";
import { guardNikoMutation, requireNikoWorkspace } from "@/lib/niko/http";
import { checkNikoPrompt } from "@/lib/niko/safety";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const workspace = await requireNikoWorkspace();
  const projects = await prisma.nikoProject.findMany({
    where: { workspaceId: workspace.id },
    orderBy: { createdAt: "desc" },
    include: {
      chats: { select: { id: true, title: true } },
      assets: { select: { id: true, kind: true, filename: true } },
    },
  });
  return jsonOk({ projects });
}

export async function POST(request: Request) {
  const guard = await guardNikoMutation(request, "projects", 20);
  if (guard.error || !guard.workspace) return guard.error!;
  const body = (await request.json().catch(() => ({}))) as {
    name?: string;
    chatId?: string;
    assetId?: string;
    projectId?: string;
  };

  if (body.projectId && (body.chatId || body.assetId)) {
    const project = await prisma.nikoProject.findFirst({
      where: { id: body.projectId, workspaceId: guard.workspace.id },
    });
    if (!project) return jsonError("Project not found.", 404);
    if (body.chatId) {
      await prisma.nikoChat.updateMany({
        where: { id: body.chatId, workspaceId: guard.workspace.id },
        data: { projectId: project.id },
      });
    }
    if (body.assetId) {
      await prisma.nikoAsset.updateMany({
        where: { id: body.assetId, workspaceId: guard.workspace.id },
        data: { projectId: project.id },
      });
    }
    return jsonOk({ project });
  }

  const safety = checkNikoPrompt(body.name || "", 60);
  if (!safety.ok) return jsonError(safety.reason);
  const project = await prisma.nikoProject.create({
    data: { workspaceId: guard.workspace.id, name: (body.name || "New project").slice(0, 60) },
  });
  return jsonOk({ project });
}
