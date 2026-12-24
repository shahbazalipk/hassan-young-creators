import { jsonError, jsonOk } from "@/lib/api";
import { prisma } from "@/lib/db";
import { guardNikoMutation, requireNikoWorkspace } from "@/lib/niko/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function publicChat(chat: {
  id: string;
  title: string;
  projectId: string | null;
  pinned: boolean;
  archived: boolean;
  updatedAt: Date;
}) {
  return {
    id: chat.id,
    title: chat.title,
    projectId: chat.projectId,
    pinned: chat.pinned,
    archived: chat.archived,
    updatedAt: chat.updatedAt.toISOString(),
  };
}

export async function GET(request: Request) {
  const workspace = await requireNikoWorkspace();
  const url = new URL(request.url);
  const q = url.searchParams.get("q")?.trim() || "";
  const archived = url.searchParams.get("archived") === "1";
  const chats = await prisma.nikoChat.findMany({
    where: {
      workspaceId: workspace.id,
      archived,
      ...(q
        ? {
            OR: [
              { title: { contains: q } },
              { messages: { some: { content: { contains: q } } } },
            ],
          }
        : {}),
    },
    orderBy: [{ pinned: "desc" }, { updatedAt: "desc" }],
    take: 200,
  });
  return jsonOk({ chats: chats.map(publicChat) });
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
  return jsonOk({ chat: publicChat(chat) });
}

export async function PATCH(request: Request) {
  const guard = await guardNikoMutation(request, "chats", 40);
  if (guard.error || !guard.workspace) return guard.error!;
  const body = (await request.json().catch(() => ({}))) as {
    id?: string;
    title?: string;
    pinned?: boolean;
    archived?: boolean;
  };
  if (!body.id) return jsonError("Missing chat id.");
  const existing = await prisma.nikoChat.findFirst({
    where: { id: body.id, workspaceId: guard.workspace.id },
  });
  if (!existing) return jsonError("Chat not found.", 404);
  const chat = await prisma.nikoChat.update({
    where: { id: existing.id },
    data: {
      title: body.title !== undefined ? body.title.slice(0, 80) : undefined,
      pinned: typeof body.pinned === "boolean" ? body.pinned : undefined,
      archived: typeof body.archived === "boolean" ? body.archived : undefined,
    },
  });
  return jsonOk({ chat: publicChat(chat) });
}

export async function DELETE(request: Request) {
  const guard = await guardNikoMutation(request, "chats", 40);
  if (guard.error || !guard.workspace) return guard.error!;
  const id = new URL(request.url).searchParams.get("id");
  if (!id) return jsonError("Missing chat id.");
  await prisma.nikoChat.deleteMany({ where: { id, workspaceId: guard.workspace.id } });
  return jsonOk({ deleted: true });
}
