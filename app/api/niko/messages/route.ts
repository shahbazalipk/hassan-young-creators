import { jsonError, jsonOk } from "@/lib/api";
import { prisma } from "@/lib/db";
import { guardNikoMutation } from "@/lib/niko/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function PATCH(request: Request) {
  const guard = await guardNikoMutation(request, "messages", 40);
  if (guard.error || !guard.workspace) return guard.error!;
  const body = (await request.json().catch(() => ({}))) as { id?: string; feedback?: string };
  if (!body.id) return jsonError("Missing message id.");
  const feedback = body.feedback === "like" || body.feedback === "dislike" ? body.feedback : "";
  const message = await prisma.nikoMessage.findFirst({
    where: { id: body.id, chat: { workspaceId: guard.workspace.id } },
  });
  if (!message) return jsonError("Message not found.", 404);
  const updated = await prisma.nikoMessage.update({
    where: { id: message.id },
    data: { feedback: message.feedback === feedback ? "" : feedback },
  });
  return jsonOk({ message: { id: updated.id, feedback: updated.feedback } });
}
