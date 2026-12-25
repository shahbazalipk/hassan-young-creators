import { jsonError, jsonOk } from "@/lib/api";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(_: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const chat = await prisma.nikoChat.findFirst({
    where: { shareToken: token, shareEnabled: true },
    include: { messages: { orderBy: { createdAt: "asc" } } },
  });
  if (!chat) return jsonError("This shared chat is unavailable.", 404);
  return jsonOk({
    chat: {
      title: chat.title,
      messages: chat.messages.map((message) => ({
        role: message.role,
        content: message.content,
        createdAt: message.createdAt.toISOString(),
      })),
    },
  });
}
