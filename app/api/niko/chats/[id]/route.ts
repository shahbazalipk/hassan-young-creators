import { jsonError, jsonOk } from "@/lib/api";
import { prisma } from "@/lib/db";
import { loadNikoWorkspace } from "@/lib/niko/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(_: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const loaded = await loadNikoWorkspace();
  if (loaded.error || !loaded.workspace) return loaded.error!;
  const workspace = loaded.workspace;
  const chat = await prisma.nikoChat.findFirst({
    where: { id, workspaceId: workspace.id },
    include: { messages: { orderBy: { createdAt: "asc" } } },
  });
  if (!chat) return jsonError("Chat not found.", 404);
  return jsonOk({
    chat: {
      id: chat.id,
      title: chat.title,
      projectId: chat.projectId,
      shareEnabled: chat.shareEnabled === true,
      sharePath: chat.shareEnabled && chat.shareToken ? `/nico-ai/s/${chat.shareToken}` : null,
      messages: chat.messages.map((message) => ({
        id: message.id,
        role: message.role,
        content: message.content,
        attachments: JSON.parse(message.attachments || "[]"),
        feedback: message.feedback || "",
        jobId: message.jobId || "",
        createdAt: message.createdAt.toISOString(),
      })),
    },
  });
}
