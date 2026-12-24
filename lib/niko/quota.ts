import { prisma } from "@/lib/db";
import { getNikoSettings, isOwnerUnlimited } from "@/lib/niko/workspace";

export type NikoUsageKind = "chat" | "image" | "video" | "edit";

function todayStamp(): string {
  return new Date().toISOString().slice(0, 10);
}

export async function consumeQuota(
  workspaceId: string,
  workspaceUserId: string | null | undefined,
  kind: NikoUsageKind
): Promise<{ ok: true; unlimited: boolean } | { ok: false; error: string }> {
  const unlimited = await isOwnerUnlimited(workspaceUserId);
  const settings = await getNikoSettings();
  const day = todayStamp();
  const usage = await prisma.nikoUsage.upsert({
    where: { workspaceId_day_kind: { workspaceId, day, kind } },
    create: { workspaceId, day, kind, count: 0 },
    update: {},
  });

  if (!unlimited) {
    const limit =
      kind === "chat"
        ? settings.guestDailyChatLimit
        : kind === "image"
          ? settings.guestDailyImageLimit
          : settings.guestDailyVideoLimit;
    if (usage.count >= limit) {
      return {
        ok: false,
        error: `Today's Neko AI ${kind} limit is reached. External provider limits still apply separately.`,
      };
    }
  }

  await prisma.nikoUsage.update({
    where: { id: usage.id },
    data: { count: { increment: 1 } },
  });
  return { ok: true, unlimited };
}
