import { jsonError, jsonOk } from "@/lib/api";
import { prisma } from "@/lib/db";
import { requireAdmin, requireUser } from "@/lib/auth";
import { createCsrfToken } from "@/lib/csrf";
import { getSession } from "@/lib/auth";
import { publicProviderStatus } from "@/lib/niko/config";
import { ffmpegAvailable } from "@/lib/niko/ffmpeg";
import { getNikoSettings, getOrCreateWorkspace, isOwnerUnlimited, NicoSignInRequired, parsePlugins } from "@/lib/niko/workspace";
import { publicAsset } from "@/lib/niko/assets";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  try {
    return await loadBootstrap();
  } catch (error) {
    if (error instanceof NicoSignInRequired) {
      const session = await getSession();
      if (!session.csrfToken) {
        session.csrfToken = createCsrfToken();
        await session.save();
      }
      return jsonError("Please sign in to use Nico AI.", 401, { csrfToken: session.csrfToken, signedIn: false });
    }
    return jsonError("Nico AI could not connect. Please retry.", 503);
  }
}

async function loadBootstrap() {
  const signedInUser = await requireUser();
  if (!signedInUser) throw new NicoSignInRequired();
  const workspace = await getOrCreateWorkspace();
  const session = await getSession();
  if (!session.csrfToken) {
    session.csrfToken = createCsrfToken();
    await session.save();
  }

  const [settings, chats, projects, assets, admin, ffmpeg, user] = await Promise.all([
    getNikoSettings(),
    prisma.nikoChat.findMany({
      where: { workspaceId: workspace.id, archived: false },
      orderBy: [{ pinned: "desc" }, { updatedAt: "desc" }],
      take: 200,
      select: { id: true, title: true, projectId: true, pinned: true, archived: true, updatedAt: true },
    }),
    prisma.nikoProject.findMany({
      where: { workspaceId: workspace.id },
      orderBy: { createdAt: "desc" },
    }),
    prisma.nikoAsset.findMany({
      where: { workspaceId: workspace.id },
      orderBy: { createdAt: "desc" },
      take: 200,
    }),
    requireAdmin(),
    ffmpegAvailable(),
    requireUser(),
  ]);

  const unlimited = await isOwnerUnlimited(workspace.userId);

  return jsonOk({
    csrfToken: session.csrfToken,
    workspaceId: workspace.id,
    isAdmin: Boolean(admin),
    profile: {
      signedIn: Boolean(user),
      displayName: user?.user.displayName || "Guest",
      email: user?.user.email || "",
    },
    unlimitedMode: unlimited,
    unlimitedSetting: settings.unlimitedMode,
    nicoEnabled: settings.nicoEnabled !== false,
    providers: await publicProviderStatus(),
    ffmpeg,
    settings: {
      chatModel: settings.chatModel,
      imageModel: settings.imageModel,
      videoModel: settings.videoModel,
      chatProvider: settings.chatProvider,
      imageProvider: settings.imageProvider,
      videoProvider: settings.videoProvider,
    },
    preferences: {
      customInstructions: workspace.customInstructions,
      preferredModel: workspace.preferredModel || settings.chatModel,
      language: workspace.language || "auto",
      theme: workspace.theme || "system",
      plugins: parsePlugins(workspace.pluginsJson),
    },
    features: {
      voiceEnabled: settings.voiceEnabled,
      uploadsEnabled: settings.uploadsEnabled,
      ttsEnabled: settings.ttsEnabled,
    },
    chats: chats.map((chat) => ({
      ...chat,
      updatedAt: chat.updatedAt.toISOString(),
    })),
    projects,
    assets: assets.map(publicAsset),
  });
}
