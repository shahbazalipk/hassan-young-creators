import { prisma } from "@/lib/db";
import { publicAsset, saveNikoAsset } from "@/lib/niko/assets";
import { getImageProviderConfig, getVideoProviderConfig, nikoSetupMessage } from "@/lib/niko/config";
import { removeSimpleBackground } from "@/lib/niko/image-edit";
import { detectNekoIntent, type NekoIntent } from "@/lib/niko/intent";
import { enqueueNikoJob } from "@/lib/niko/jobs";
import { editProviderImage, generateProviderImage } from "@/lib/niko/providers/image";
import { consumeQuota } from "@/lib/niko/quota";
import { checkNikoPrompt } from "@/lib/niko/safety";
import { getObject } from "@/lib/niko/storage";
import { parsePlugins } from "@/lib/niko/workspace";
import { prisma as db } from "@/lib/db";
import { randomToken } from "@/lib/security";
import sharp from "sharp";

export type NekoToolAsset = ReturnType<typeof publicAsset>;

export type NekoToolResult = {
  intent: NekoIntent["type"];
  text: string;
  assets: NekoToolAsset[];
};

async function asPng(body: Buffer) {
  return Buffer.from(await sharp(body).rotate().png().toBuffer());
}

async function publicImageUrl(asset: { id: string; shareToken: string | null }) {
  const shareToken = asset.shareToken || randomToken(16);
  if (!asset.shareToken) {
    await prisma.nikoAsset.update({ where: { id: asset.id }, data: { shareToken } });
  }
  const base = (process.env.APP_URL || "").replace(/\/$/, "");
  return `${base}/api/niko/share/${shareToken}`;
}

async function waitForJob(workspaceId: string, jobId: string, timeoutMs = 120_000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const job = await prisma.nikoJob.findFirst({ where: { id: jobId, workspaceId } });
    if (!job) throw new Error("That generation job could not be found.");
    if (job.status === "queued") enqueueNikoJob(job.id);
    if (job.status === "failed") throw new Error(job.error || "Generation failed.");
    if (job.status === "succeeded") {
      const output = JSON.parse(job.outputJson || "{}") as { assetId?: string };
      if (!output.assetId) throw new Error("Generation finished without a file.");
      const asset = await prisma.nikoAsset.findFirst({
        where: { id: output.assetId, workspaceId },
      });
      if (!asset) throw new Error("The generated file could not be saved.");
      return publicAsset(asset);
    }
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  throw new Error("That generation is taking too long. Please retry in a moment.");
}

export async function runNekoTool(options: {
  workspaceId: string;
  userId?: string | null;
  chatId: string;
  message: string;
  assets: Array<{ id: string; kind: string; storageKey: string; shareToken: string | null }>;
}): Promise<NekoToolResult | null> {
  const intent = detectNekoIntent(
    options.message,
    options.assets.map((asset) => ({ id: asset.id, kind: asset.kind }))
  );
  if (intent.type === "chat" || intent.type === "document") return null;
  const workspace = await db.nikoWorkspace.findUnique({ where: { id: options.workspaceId } });
  const plugins = parsePlugins(workspace?.pluginsJson);
  if ((intent.type === "image-generate" || intent.type === "image-edit" || intent.type === "image-background") && !plugins.images) {
    throw new Error("Image tools are turned off in Plugins.");
  }
  if ((intent.type === "video-generate" || intent.type === "image-to-video") && !plugins.video) {
    throw new Error("Video tools are turned off in Plugins.");
  }

  if (intent.type === "image-generate") {
    const safety = checkNikoPrompt(intent.prompt);
    if (!safety.ok) throw new Error(safety.reason);
    const imageConfig = await getImageProviderConfig();
    if (!imageConfig.configured) throw new Error(imageConfig.setupMessage || nikoSetupMessage("image"));
    const quota = await consumeQuota(options.workspaceId, options.userId, "image");
    if (!quota.ok) throw new Error(quota.error);
    const image = await asPng(await generateProviderImage(intent.prompt));
    const asset = await saveNikoAsset({
      workspaceId: options.workspaceId,
      chatId: options.chatId,
      kind: "image",
      filename: "nico-image.png",
      mimeType: "image/png",
      body: image,
      source: "generated",
    });
    return {
      intent: intent.type,
      text: "Here’s the picture I created.",
      assets: [publicAsset(asset)],
    };
  }

  if (intent.type === "image-background" || intent.type === "image-edit") {
    const source = options.assets.find((asset) => asset.id === intent.assetId);
    if (!source) throw new Error("Please attach the picture you want to edit.");
    const body = await getObject(source.storageKey);
    let output: Buffer;
    let filename = "nico-edited.png";
    if (intent.type === "image-background") {
      output = await removeSimpleBackground(body);
      filename = "nico-cutout.png";
    } else {
      const safety = checkNikoPrompt(intent.prompt);
      if (!safety.ok) throw new Error(safety.reason);
      const imageConfig = await getImageProviderConfig();
      if (!imageConfig.configured) throw new Error(imageConfig.setupMessage || nikoSetupMessage("image"));
      const owned = await prisma.nikoAsset.findFirst({
        where: { id: source.id, workspaceId: options.workspaceId },
      });
      if (!owned) throw new Error("That picture is not in this library.");
      output = await asPng(
        await editProviderImage({
          prompt: intent.prompt,
          image: body,
          publicImageUrl: await publicImageUrl(owned),
        })
      );
    }
    const asset = await saveNikoAsset({
      workspaceId: options.workspaceId,
      chatId: options.chatId,
      kind: "image",
      filename,
      mimeType: "image/png",
      body: output,
      source: "generated",
    });
    return {
      intent: intent.type,
      text: intent.type === "image-background" ? "I removed the background from that picture." : "Here’s the edited picture.",
      assets: [publicAsset(asset)],
    };
  }

  const videoConfig = await getVideoProviderConfig();
  if (!videoConfig.configured) throw new Error(videoConfig.setupMessage || nikoSetupMessage("video"));
  const quota = await consumeQuota(options.workspaceId, options.userId, "video");
  if (!quota.ok) throw new Error(quota.error);

  if (intent.type === "video-generate") {
    const safety = checkNikoPrompt(intent.prompt);
    if (!safety.ok) throw new Error(safety.reason);
    const job = await prisma.nikoJob.create({
      data: {
        workspaceId: options.workspaceId,
        type: "video-generate",
        status: "queued",
        progress: 0,
        inputJson: JSON.stringify({ prompt: intent.prompt, chatId: options.chatId }),
      },
    });
    enqueueNikoJob(job.id);
    const asset = await waitForJob(options.workspaceId, job.id);
    await prisma.nikoAsset.updateMany({
      where: { id: asset.id, workspaceId: options.workspaceId },
      data: { chatId: options.chatId, source: "generated" },
    });
    return { intent: intent.type, text: "Here’s the video I created.", assets: [asset] };
  }

  const job = await prisma.nikoJob.create({
    data: {
      workspaceId: options.workspaceId,
      type: "image-to-video",
      status: "queued",
      progress: 0,
      inputJson: JSON.stringify({
        prompt: intent.prompt,
        assetId: intent.assetId,
        chatId: options.chatId,
      }),
    },
  });
  enqueueNikoJob(job.id);
  const asset = await waitForJob(options.workspaceId, job.id);
  await prisma.nikoAsset.updateMany({
    where: { id: asset.id, workspaceId: options.workspaceId },
    data: { chatId: options.chatId, source: "generated" },
  });
  return { intent: intent.type, text: "Here’s the animation I created from that picture.", assets: [asset] };
}
