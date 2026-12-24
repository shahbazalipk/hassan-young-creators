import { jsonError } from "@/lib/api";
import { prisma } from "@/lib/db";
import { getObject } from "@/lib/niko/storage";
import { guardNikoMutation } from "@/lib/niko/http";
import { consumeQuota } from "@/lib/niko/quota";
import { checkNikoPrompt } from "@/lib/niko/safety";
import { streamChatCompletion, type ChatContentPart, type ChatTurn } from "@/lib/niko/providers/chat";
import { getChatProviderConfig, nikoSetupMessage } from "@/lib/niko/config";
import { extractDocumentText } from "@/lib/niko/documents";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  const guard = await guardNikoMutation(request, "chat", 40);
  if (guard.error || !guard.workspace) return guard.error!;

  const body = (await request.json().catch(() => ({}))) as {
    chatId?: string;
    message?: string;
    assetIds?: string[];
    model?: string;
  };
  const safety = checkNikoPrompt(body.message || "");
  if (!safety.ok) return jsonError(safety.reason);

  const config = getChatProviderConfig(body.model);
  if (!config.configured) return jsonError(nikoSetupMessage("chat"), 503);

  const quota = await consumeQuota(guard.workspace.id, guard.workspace.userId, "chat");
  if (!quota.ok) return jsonError(quota.error, 429);

  let chat = body.chatId
    ? await prisma.nikoChat.findFirst({ where: { id: body.chatId, workspaceId: guard.workspace.id } })
    : null;
  if (!chat) {
    chat = await prisma.nikoChat.create({
      data: {
        workspaceId: guard.workspace.id,
        title: (body.message || "New chat").slice(0, 48),
      },
    });
  }

  const assetIds = Array.isArray(body.assetIds) ? body.assetIds.slice(0, 4) : [];
  const assets = assetIds.length
    ? await prisma.nikoAsset.findMany({
        where: { workspaceId: guard.workspace.id, id: { in: assetIds } },
      })
    : [];

  await prisma.nikoMessage.create({
    data: {
      chatId: chat.id,
      role: "user",
      content: body.message || "",
      attachments: JSON.stringify(assets.map((asset) => asset.id)),
    },
  });

  const history = await prisma.nikoMessage.findMany({
    where: { chatId: chat.id },
    orderBy: { createdAt: "asc" },
    take: 24,
  });

  const turns: ChatTurn[] = [];
  for (const message of history) {
    if (message.role !== "user" && message.role !== "assistant") continue;
    if (message.role === "assistant") {
      turns.push({ role: "assistant", content: message.content });
      continue;
    }
    const ids = JSON.parse(message.attachments || "[]") as string[];
    const attached = assets.filter((asset) => ids.includes(asset.id));
    if (!attached.length) {
      turns.push({ role: "user", content: message.content });
      continue;
    }
    const parts: ChatContentPart[] = [{ type: "text", text: message.content }];
    for (const asset of attached) {
      const file = await getObject(asset.storageKey);
      if (asset.mimeType.startsWith("image/")) {
        parts.push({
          type: "image_url",
          image_url: { url: `data:${asset.mimeType};base64,${file.toString("base64")}` },
        });
      } else {
        try {
          const text = extractDocumentText(asset.filename, asset.mimeType, file);
          parts[0] = {
            type: "text",
            text: `${message.content}\n\nDocument "${asset.filename}":\n${text.slice(0, 12_000)}`,
          };
        } catch (error) {
          parts[0] = {
            type: "text",
            text: `${message.content}\n\nCould not read ${asset.filename}: ${
              error instanceof Error ? error.message : "unsupported file"
            }`,
          };
        }
      }
    }
    turns.push({ role: "user", content: parts });
  }

  let stream: ReadableStream<Uint8Array>;
  try {
    stream = await streamChatCompletion({ messages: turns, model: body.model });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Chat failed.", 502);
  }

  const chatId = chat.id;
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  let assistant = "";

  const wrapped = new ReadableStream<Uint8Array>({
    async start(controller) {
      controller.enqueue(encoder.encode(`data: ${JSON.stringify({ chatId })}\n\n`));
      const reader = stream.getReader();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          const text = decoder.decode(value, { stream: true });
          controller.enqueue(value);
          for (const line of text.split("\n")) {
            const trimmed = line.trim();
            if (!trimmed.startsWith("data:")) continue;
            const payload = trimmed.slice(5).trim();
            if (!payload || payload === "[DONE]") continue;
            try {
              const json = JSON.parse(payload) as { token?: string };
              if (json.token) assistant += json.token;
            } catch {
              // Ignore partial chunks.
            }
          }
        }
        if (assistant.trim()) {
          await prisma.nikoMessage.create({
            data: { chatId, role: "assistant", content: assistant },
          });
          await prisma.nikoChat.update({
            where: { id: chatId },
            data: {
              updatedAt: new Date(),
              title: chat.title === "New chat" ? (body.message || "New chat").slice(0, 48) : chat.title,
            },
          });
        }
        controller.close();
      } catch (error) {
        controller.error(error);
      }
    },
  });

  return new Response(wrapped, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
