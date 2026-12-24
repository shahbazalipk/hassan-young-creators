import { jsonError, jsonOk, requireAdminApi, requireCsrf } from "@/lib/api";
import { prisma } from "@/lib/db";
import { publicProviderStatus } from "@/lib/niko/config";
import { ffmpegAvailable } from "@/lib/niko/ffmpeg";
import { getNikoSettings } from "@/lib/niko/workspace";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const admin = await requireAdminApi();
  if (admin.response) return admin.response;

  const [settings, workspaces, chats, assets, jobs, users, usage, ffmpeg] = await Promise.all([
    getNikoSettings(),
    prisma.nikoWorkspace.count(),
    prisma.nikoChat.count(),
    prisma.nikoAsset.count(),
    prisma.nikoJob.count(),
    prisma.appUser.findMany({
      orderBy: { createdAt: "desc" },
      take: 50,
      select: { id: true, email: true, displayName: true, role: true, createdAt: true },
    }),
    prisma.nikoUsage.findMany({ orderBy: { day: "desc" }, take: 40 }),
    ffmpegAvailable(),
  ]);

  const storageBytes = await prisma.nikoAsset.aggregate({ _sum: { sizeBytes: true } });

  return jsonOk({
    settings: {
      unlimitedMode: settings.unlimitedMode,
      chatProvider: settings.chatProvider,
      imageProvider: settings.imageProvider,
      videoProvider: settings.videoProvider,
      chatModel: settings.chatModel,
      imageModel: settings.imageModel,
      videoModel: settings.videoModel,
      guestDailyChatLimit: settings.guestDailyChatLimit,
      guestDailyImageLimit: settings.guestDailyImageLimit,
      guestDailyVideoLimit: settings.guestDailyVideoLimit,
      systemInstructions: settings.systemInstructions,
      voiceEnabled: settings.voiceEnabled,
      uploadsEnabled: settings.uploadsEnabled,
      ttsEnabled: settings.ttsEnabled,
    },
    providers: publicProviderStatus(),
    keys: {
      chat: publicProviderStatus().chat.configured,
      image: publicProviderStatus().image.configured,
      video: publicProviderStatus().video.configured,
      note: "API keys stay in server environment variables and are never shown here.",
    },
    stats: {
      workspaces,
      chats,
      assets,
      jobs,
      storageBytes: storageBytes._sum.sizeBytes || 0,
      ffmpeg,
    },
    users: users.map((user) => ({
      ...user,
      createdAt: user.createdAt.toISOString(),
    })),
    usage,
  });
}

export async function PATCH(request: Request) {
  const admin = await requireAdminApi();
  if (admin.response) return admin.response;
  const csrfError = requireCsrf(request.headers.get("x-csrf-token"));
  if (csrfError) return csrfError;

  const body = (await request.json().catch(() => ({}))) as {
    unlimitedMode?: boolean;
    chatProvider?: string;
    imageProvider?: string;
    videoProvider?: string;
    chatModel?: string;
    imageModel?: string;
    videoModel?: string;
    guestDailyChatLimit?: number;
    guestDailyImageLimit?: number;
    guestDailyVideoLimit?: number;
    systemInstructions?: string;
    voiceEnabled?: boolean;
    uploadsEnabled?: boolean;
    ttsEnabled?: boolean;
  };

  const settings = await prisma.nikoSetting.upsert({
    where: { id: "default" },
    create: { id: "default" },
    update: {},
  });

  const updated = await prisma.nikoSetting.update({
    where: { id: settings.id },
    data: {
      unlimitedMode: typeof body.unlimitedMode === "boolean" ? body.unlimitedMode : undefined,
      chatProvider: body.chatProvider?.slice(0, 40),
      imageProvider: body.imageProvider?.slice(0, 40),
      videoProvider: body.videoProvider?.slice(0, 40),
      chatModel: body.chatModel?.slice(0, 80),
      imageModel: body.imageModel?.slice(0, 80),
      videoModel: body.videoModel?.slice(0, 80),
      guestDailyChatLimit:
        typeof body.guestDailyChatLimit === "number" ? Math.max(1, body.guestDailyChatLimit) : undefined,
      guestDailyImageLimit:
        typeof body.guestDailyImageLimit === "number" ? Math.max(1, body.guestDailyImageLimit) : undefined,
      guestDailyVideoLimit:
        typeof body.guestDailyVideoLimit === "number" ? Math.max(1, body.guestDailyVideoLimit) : undefined,
      systemInstructions:
        body.systemInstructions !== undefined ? body.systemInstructions.slice(0, 4000) : undefined,
      voiceEnabled: typeof body.voiceEnabled === "boolean" ? body.voiceEnabled : undefined,
      uploadsEnabled: typeof body.uploadsEnabled === "boolean" ? body.uploadsEnabled : undefined,
      ttsEnabled: typeof body.ttsEnabled === "boolean" ? body.ttsEnabled : undefined,
    },
  });

  return jsonOk({
    settings: {
      unlimitedMode: updated.unlimitedMode,
      chatProvider: updated.chatProvider,
      imageProvider: updated.imageProvider,
      videoProvider: updated.videoProvider,
    },
    notice:
      "Unlimited Mode removes Nico AI app quotas for the owner only. External AI providers still apply their own limits.",
  });
}

export async function POST() {
  return jsonError("Use PATCH to update Nico AI admin settings.", 405);
}
