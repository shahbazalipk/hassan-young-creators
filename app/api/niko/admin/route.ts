import { jsonError, jsonOk, requireAdminApi, requireCsrf } from "@/lib/api";
import { prisma } from "@/lib/db";
import { publicProviderStatus } from "@/lib/niko/config";
import { ffmpegAvailable } from "@/lib/niko/ffmpeg";
import { completeChat } from "@/lib/niko/providers/chat";
import { generateProviderImage } from "@/lib/niko/providers/image";
import { generateProviderVideo } from "@/lib/niko/providers/video";
import { encryptSecret } from "@/lib/niko/secrets";
import { getNikoSettings } from "@/lib/niko/workspace";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function keyFlags(settings: {
  chatApiKeyEnc: string;
  imageApiKeyEnc: string;
  videoApiKeyEnc: string;
}) {
  return {
    chatSaved: Boolean(settings.chatApiKeyEnc),
    imageSaved: Boolean(settings.imageApiKeyEnc),
    videoSaved: Boolean(settings.videoApiKeyEnc),
  };
}

export async function GET() {
  const admin = await requireAdminApi();
  if (admin.response) return admin.response;

  const [settings, workspaces, chats, assets, jobs, users, usage, ffmpeg, providers] = await Promise.all([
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
    publicProviderStatus(),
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
      nicoEnabled: settings.nicoEnabled !== false,
      chatEnabled: settings.chatEnabled !== false,
      imageEnabled: settings.imageEnabled !== false,
      videoEnabled: settings.videoEnabled !== false,
      chatBaseUrl: settings.chatBaseUrl,
      imageBaseUrl: settings.imageBaseUrl,
      videoBaseUrl: settings.videoBaseUrl,
      guestDailyChatLimit: settings.guestDailyChatLimit,
      guestDailyImageLimit: settings.guestDailyImageLimit,
      guestDailyVideoLimit: settings.guestDailyVideoLimit,
      systemInstructions: settings.systemInstructions,
      voiceEnabled: settings.voiceEnabled,
      uploadsEnabled: settings.uploadsEnabled,
      ttsEnabled: settings.ttsEnabled,
    },
    providers,
    keys: {
      chat: providers.chat.configured,
      image: providers.image.configured,
      video: providers.video.configured,
      ...keyFlags(settings),
      note: "API keys stay encrypted on the server and are never shown here.",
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
    nicoEnabled?: boolean;
    chatEnabled?: boolean;
    imageEnabled?: boolean;
    videoEnabled?: boolean;
    chatBaseUrl?: string;
    imageBaseUrl?: string;
    videoBaseUrl?: string;
    chatApiKey?: string;
    imageApiKey?: string;
    videoApiKey?: string;
    clearChatApiKey?: boolean;
    clearImageApiKey?: boolean;
    clearVideoApiKey?: boolean;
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
      nicoEnabled: typeof body.nicoEnabled === "boolean" ? body.nicoEnabled : undefined,
      chatEnabled: typeof body.chatEnabled === "boolean" ? body.chatEnabled : undefined,
      imageEnabled: typeof body.imageEnabled === "boolean" ? body.imageEnabled : undefined,
      videoEnabled: typeof body.videoEnabled === "boolean" ? body.videoEnabled : undefined,
      chatBaseUrl: body.chatBaseUrl !== undefined ? body.chatBaseUrl.slice(0, 200) : undefined,
      imageBaseUrl: body.imageBaseUrl !== undefined ? body.imageBaseUrl.slice(0, 200) : undefined,
      videoBaseUrl: body.videoBaseUrl !== undefined ? body.videoBaseUrl.slice(0, 200) : undefined,
      chatApiKeyEnc:
        body.clearChatApiKey === true
          ? ""
          : body.chatApiKey?.trim()
            ? encryptSecret(body.chatApiKey)
            : undefined,
      imageApiKeyEnc:
        body.clearImageApiKey === true
          ? ""
          : body.imageApiKey?.trim()
            ? encryptSecret(body.imageApiKey)
            : undefined,
      videoApiKeyEnc:
        body.clearVideoApiKey === true
          ? ""
          : body.videoApiKey?.trim()
            ? encryptSecret(body.videoApiKey)
            : undefined,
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
      nicoEnabled: updated.nicoEnabled,
      chatEnabled: updated.chatEnabled,
      imageEnabled: updated.imageEnabled,
      videoEnabled: updated.videoEnabled,
    },
    notice:
      "Provider settings saved. API keys stay encrypted on the server. Free fallbacks stay available when no key is stored.",
  });
}

export async function POST(request: Request) {
  const admin = await requireAdminApi();
  if (admin.response) return admin.response;
  const csrfError = requireCsrf(request.headers.get("x-csrf-token"));
  if (csrfError) return csrfError;

  const body = (await request.json().catch(() => ({}))) as { action?: string; kind?: string };
  if (body.action !== "test") return jsonError("Use POST to test an AI provider connection.", 405);

  try {
    if (body.kind === "chat") {
      const reply = await completeChat({
        messages: [{ role: "user", content: "Reply with exactly: NICO_CHAT_OK" }],
      });
      if (!reply) return jsonError("Chat connection failed.", 502);
      return jsonOk({ kind: "chat", connected: true, detail: "Chat connection succeeded." });
    }
    if (body.kind === "image") {
      const image = await generateProviderImage("a simple red apple on a white table, child-safe illustration");
      if (image.length < 1000) return jsonError("Image connection failed.", 502);
      return jsonOk({ kind: "image", connected: true, detail: "Image connection succeeded." });
    }
    if (body.kind === "video") {
      const video = await generateProviderVideo({
        prompt: "A red ball bouncing on a wooden table, simple lighting",
      });
      if (video.length < 1000) return jsonError("Video connection failed.", 502);
      return jsonOk({ kind: "video", connected: true, detail: "Video connection succeeded." });
    }
    return jsonError("Choose chat, image, or video to test.");
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Connection test failed.", 502);
  }
}
