import { jsonError, jsonOk } from "@/lib/api";
import { prisma } from "@/lib/db";
import { guardNikoMutation, requireNikoWorkspace } from "@/lib/niko/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const workspace = await requireNikoWorkspace();
  const q = new URL(request.url).searchParams.get("q")?.trim() || "";
  const chats = await prisma.nikoChat.findMany({
    where: {
      workspaceId: workspace.id,
      ...(q
        ? {
            OR: [
              { title: { contains: q } },
              { messages: { some: { content: { contains: q } } } },
            ],
          }
        : {}),
    },
    orderBy: { updatedAt: "desc" },
    take: 80,
    select: { id: true, title: true, projectId: true, updatedAt: true },
  });
  return jsonOk({
    chats: chats.map((chat) => ({ ...chat, updatedAt: chat.updatedAt.toISOString() })),
  });
}

export async function POST(request: Request) {
  const guard = await guardNikoMutation(request, "chats", 40);
  if (guard.error || !guard.workspace) return guard.error!;
  const body = (await request.json().catch(() => ({}))) as { title?: string; projectId?: string };
  const chat = await prisma.nikoChat.create({
    data: {
      workspaceId: guard.workspace.id,
      title: (body.title || "New chat").slice(0, 80),
      projectId: body.projectId || null,
    },
  });
  return jsonOk({ chat: { id: chat.id, title: chat.title, projectId: chat.projectId } });
}

export async function DELETE(request: Request) {
  const guard = await guardNikoMutation(request, "chats", 40);
  if (guard.error || !guard.workspace) return guard.error!;
  const id = new URL(request.url).searchParams.get("id");
  if (!id) return jsonError("Missing chat id.");
  await prisma.nikoChat.deleteMany({ where: { id, workspaceId: guard.workspace.id } });
  return jsonOk({ deleted: true });
}
