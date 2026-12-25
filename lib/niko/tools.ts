import { prisma } from "@/lib/db";
import { getImageProviderConfig, getVideoProviderConfig, nikoSetupMessage } from "@/lib/niko/config";
import { detectNekoIntent, mediaKindForIntent, type NekoIntent } from "@/lib/niko/intent";
import { enqueueNikoJob } from "@/lib/niko/jobs";
import { consumeQuota } from "@/lib/niko/quota";
import { checkNikoPrompt } from "@/lib/niko/safety";
import { parsePlugins } from "@/lib/niko/workspace";
import { prisma as db } from "@/lib/db";

export type NekoMediaJob = {
  intent: NekoIntent["type"];
  kind: "image" | "video";
  jobId: string;
  text: string;
};

export async function startNekoMediaJob(options: {
  workspaceId: string;
  userId?: string | null;
  chatId: string;
  messageId?: string;
  message: string;
  assets: Array<{ id: string; kind: string; storageKey: string; shareToken: string | null }>;
}): Promise<NekoMediaJob | null> {
  const intent = detectNekoIntent(
    options.message,
    options.assets.map((asset) => ({ id: asset.id, kind: asset.kind }))
  );
  const kind = mediaKindForIntent(intent);
  if (!kind) return null;

  const workspace = await db.nikoWorkspace.findUnique({ where: { id: options.workspaceId } });
  const plugins = parsePlugins(workspace?.pluginsJson);
  if (kind === "image" && !plugins.images) {
    throw new Error("Image tools are turned off in Plugins.");
  }
  if (kind === "video" && !plugins.video) {
    throw new Error("Video tools are turned off in Plugins.");
  }

  if (intent.type === "image-generate" || intent.type === "image-edit") {
    const safety = checkNikoPrompt(intent.prompt);
    if (!safety.ok) throw new Error(safety.reason);
    const imageConfig = await getImageProviderConfig();
    if (!imageConfig.configured) throw new Error(imageConfig.setupMessage || nikoSetupMessage("image"));
    const quota = await consumeQuota(options.workspaceId, options.userId, "image");
    if (!quota.ok) throw new Error(quota.error);
  }

  if (intent.type === "image-edit" || intent.type === "image-background" || intent.type === "image-to-video") {
    const source = options.assets.find((asset) => asset.id === intent.assetId);
    if (!source) throw new Error("Please attach the picture you want to use.");
  }

  if (intent.type === "video-generate" || intent.type === "image-to-video") {
    const prompt = intent.prompt;
    const safety = checkNikoPrompt(prompt);
    if (!safety.ok) throw new Error(safety.reason);
    const videoConfig = await getVideoProviderConfig();
    if (!videoConfig.configured) throw new Error(videoConfig.setupMessage || nikoSetupMessage("video"));
    const quota = await consumeQuota(options.workspaceId, options.userId, "video");
    if (!quota.ok) throw new Error(quota.error);
  }

  const input: Record<string, unknown> = {
    chatId: options.chatId,
    messageId: options.messageId || "",
    prompt: "prompt" in intent ? intent.prompt : options.message,
  };
  if ("assetId" in intent) input.assetId = intent.assetId;

  const job = await prisma.nikoJob.create({
    data: {
      workspaceId: options.workspaceId,
      type: intent.type,
      status: "queued",
      progress: 0,
      inputJson: JSON.stringify(input),
    },
  });
  enqueueNikoJob(job.id);
  return {
    intent: intent.type,
    kind,
    jobId: job.id,
    text: kind === "video" ? "Your video is being created" : "Your picture is being created",
  };
}
