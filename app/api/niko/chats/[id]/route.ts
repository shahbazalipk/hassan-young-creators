import { jsonError, jsonOk } from "@/lib/api";
import { prisma } from "@/lib/db";
import { requireNikoWorkspace } from "@/lib/niko/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(_: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const workspace = await requireNikoWorkspace();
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
      messages: chat.messages.map((message) => ({
        id: message.id,
        role: message.role,
        content: message.content,
        attachments: JSON.parse(message.attachments || "[]"),
        feedback: message.feedback || "",
        createdAt: message.createdAt.toISOString(),
      })),
    },
  });
}
