import { prisma } from "@/lib/db";
import { getObject } from "@/lib/niko/storage";
import { publicAsset, saveNikoAsset } from "@/lib/niko/assets";
import {
  addSubtitles,
  animateStill,
  compressVideo,
  mergeVideos,
  replaceAudio,
  resizeVideo,
  trimVideo,
} from "@/lib/niko/ffmpeg";
import { generateProviderVideo } from "@/lib/niko/providers/video";
import { editProviderImage, generateProviderImage } from "@/lib/niko/providers/image";
import { prepareImageForModel, removeSimpleBackground } from "@/lib/niko/image-edit";
import { randomToken } from "@/lib/security";
import sharp from "sharp";

const runningJobs = new Set<string>();

async function setJob(
  id: string,
  data: { status?: string; progress?: number; outputJson?: string; error?: string | null }
) {
  await prisma.nikoJob.update({ where: { id }, data });
}

async function loadAssetBuffer(workspaceId: string, assetId: string) {
  const asset = await prisma.nikoAsset.findFirst({ where: { id: assetId, workspaceId } });
  if (!asset) throw new Error("That file is not in this workspace.");
  return { asset, body: await getObject(asset.storageKey) };
}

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

async function finishMediaMessage(options: {
  messageId?: string;
  chatId?: string;
  text: string;
  assetId: string;
}) {
  if (options.messageId) {
    await prisma.nikoMessage.updateMany({
      where: { id: options.messageId },
      data: {
        content: options.text,
        attachments: JSON.stringify([options.assetId]),
      },
    });
  }
  if (options.chatId) {
    await prisma.nikoChat.updateMany({
      where: { id: options.chatId },
      data: { updatedAt: new Date() },
    });
  }
}

async function failMediaMessage(messageId: string | undefined, error: string) {
  if (!messageId) return;
  await prisma.nikoMessage.updateMany({
    where: { id: messageId },
    data: { content: error },
  });
}

export async function processNikoJob(jobId: string): Promise<void> {
  const job = await prisma.nikoJob.findUnique({ where: { id: jobId } });
  if (!job || job.status === "succeeded") return;

  await setJob(jobId, { status: "running", progress: 0, error: null });
  const input = JSON.parse(job.inputJson) as Record<string, unknown>;
  const messageId = typeof input.messageId === "string" ? input.messageId : undefined;
  const chatId = typeof input.chatId === "string" ? input.chatId : undefined;
  const heartbeat = setInterval(() => {
    void setJob(jobId, { status: "running" });
  }, 15_000);

  try {
    if (job.type === "image-generate" || job.type === "image-edit" || job.type === "image-background") {
      const prompt = String(input.prompt || "");
      let output: Buffer;
      let filename = "nico-image.png";
      let readyText = "Your picture is ready";
      if (job.type === "image-generate") {
        output = await asPng(await generateProviderImage(prompt, String(input.model || "")));
      } else {
        const assetId = String(input.assetId || "");
        const source = await loadAssetBuffer(job.workspaceId, assetId);
        const prepared = await prepareImageForModel(source.body);
        if (job.type === "image-background") {
          output = await removeSimpleBackground(prepared);
          filename = "nico-cutout.png";
        } else {
          output = await asPng(
            await editProviderImage({
              prompt,
              image: prepared,
              model: String(input.model || ""),
              publicImageUrl: await publicImageUrl(source.asset),
            })
          );
          filename = "nico-edited.png";
        }
      }
      const asset = await saveNikoAsset({
        workspaceId: job.workspaceId,
        kind: "image",
        filename,
        mimeType: "image/png",
        body: output,
        projectId: typeof input.projectId === "string" ? input.projectId : null,
        chatId: chatId || null,
        source: "generated",
      });
      await setJob(jobId, {
        status: "succeeded",
        progress: 100,
        outputJson: JSON.stringify({ assetId: asset.id, progressKnown: false }),
      });
      await finishMediaMessage({ messageId, chatId, text: readyText, assetId: asset.id });
      return;
    }

    if (job.type === "video-generate" || job.type === "image-to-video") {
      const prompt = String(input.prompt || (job.type === "image-to-video" ? "Bring this picture to life with gentle natural motion" : ""));
      let image: Buffer | undefined;
      let imageUrl: string | undefined;
      if (typeof input.assetId === "string" && input.assetId) {
        const source = await loadAssetBuffer(job.workspaceId, input.assetId);
        image = await prepareImageForModel(source.body);
        imageUrl = await publicImageUrl(source.asset);
      }
      let progressKnown = false;
      const body = await generateProviderVideo({
        prompt,
        image,
        model: String(input.model || ""),
        publicImageUrl: imageUrl,
        onProgress: (progress) => {
          progressKnown = true;
          void setJob(jobId, { progress });
        },
      });
      const asset = await saveNikoAsset({
        workspaceId: job.workspaceId,
        kind: "video",
        filename: job.type === "image-to-video" ? "niko-image-video.mp4" : "niko-video.mp4",
        mimeType: "video/mp4",
        body,
        projectId: typeof input.projectId === "string" ? input.projectId : null,
        chatId: chatId || null,
        source: "generated",
      });
      await setJob(jobId, {
        status: "succeeded",
        progress: progressKnown ? 100 : 0,
        outputJson: JSON.stringify({ assetId: asset.id, progressKnown }),
      });
      await finishMediaMessage({
        messageId,
        chatId,
        text: "Your video is ready",
        assetId: asset.id,
      });
      return;
    }

    if (job.type === "image-animate") {
      let image: Buffer;
      if (typeof input.assetId === "string") {
        image = (await loadAssetBuffer(job.workspaceId, input.assetId)).body;
      } else {
        image = await generateProviderImage(String(input.prompt || "friendly colorful scene"));
      }
      const video = await animateStill(image, (progress) => {
        void setJob(jobId, { progress });
      });
      const asset = await saveNikoAsset({
        workspaceId: job.workspaceId,
        kind: "video",
        filename: "niko-animated.mp4",
        mimeType: "video/mp4",
        body: video,
        projectId: typeof input.projectId === "string" ? input.projectId : null,
        chatId: chatId || null,
        source: "generated",
      });
      await setJob(jobId, {
        status: "succeeded",
        progress: 100,
        outputJson: JSON.stringify({ assetId: asset.id, progressKnown: true }),
      });
      await finishMediaMessage({ messageId, chatId, text: "Your video is ready", assetId: asset.id });
      return;
    }

    if (job.type === "video-edit") {
      const action = String(input.action || "");
      const assetId = String(input.assetId || "");
      const { body } = await loadAssetBuffer(job.workspaceId, assetId);
      const onProgress = (progress: number) => {
        void setJob(jobId, { progress });
      };
      let output: Buffer;
      if (action === "trim") {
        output = await trimVideo(body, Number(input.start || 0), Number(input.end || 3), onProgress);
      } else if (action === "merge") {
        const extraIds = Array.isArray(input.extraAssetIds) ? input.extraAssetIds.map(String) : [];
        const extras = [];
        for (const extraId of extraIds) {
          extras.push((await loadAssetBuffer(job.workspaceId, extraId)).body);
        }
        output = await mergeVideos([body, ...extras], onProgress);
      } else if (action === "resize") {
        output = await resizeVideo(body, Number(input.width || 640), Number(input.height || 360), onProgress);
      } else if (action === "compress") {
        output = await compressVideo(body, onProgress);
      } else if (action === "subtitles") {
        output = await addSubtitles(body, String(input.srt || "1\n00:00:00,000 --> 00:00:02,000\nHello from Nico AI\n"), onProgress);
      } else if (action === "audio") {
        const audioId = String(input.audioAssetId || "");
        const audio = await loadAssetBuffer(job.workspaceId, audioId);
        output = await replaceAudio(body, audio.body, onProgress);
      } else {
        throw new Error("Unknown video edit.");
      }
      const asset = await saveNikoAsset({
        workspaceId: job.workspaceId,
        kind: "video",
        filename: `niko-${action || "edit"}.mp4`,
        mimeType: "video/mp4",
        body: output,
        projectId: typeof input.projectId === "string" ? input.projectId : null,
      });
      await setJob(jobId, {
        status: "succeeded",
        progress: 100,
        outputJson: JSON.stringify({ assetId: asset.id, progressKnown: true }),
      });
      return;
    }

    throw new Error("Unknown background job.");
  } catch (error) {
    const message = error instanceof Error ? error.message : "The job failed.";
    await setJob(jobId, {
      status: "failed",
      error: message,
    });
    await failMediaMessage(messageId, message);
  } finally {
    clearInterval(heartbeat);
  }
}

export function enqueueNikoJob(jobId: string) {
  if (runningJobs.has(jobId)) return;
  runningJobs.add(jobId);
  void processNikoJob(jobId).finally(() => runningJobs.delete(jobId));
}

export function isNikoJobActive(jobId: string) {
  return runningJobs.has(jobId);
}

export async function retryNikoJob(jobId: string, workspaceId: string) {
  const job = await prisma.nikoJob.findFirst({ where: { id: jobId, workspaceId } });
  if (!job) throw new Error("That generation job could not be found.");
  if (job.status === "succeeded") return job;
  await prisma.nikoJob.update({
    where: { id: job.id },
    data: { status: "queued", progress: 0, error: null, outputJson: null },
  });
  const input = JSON.parse(job.inputJson) as { messageId?: string };
  if (input.messageId) {
    const kind = job.type.startsWith("video") || job.type === "image-to-video" || job.type === "image-animate" ? "video" : "image";
    await prisma.nikoMessage.updateMany({
      where: { id: input.messageId },
      data: {
        content: kind === "video" ? "Your video is being created" : "Your picture is being created",
        attachments: "[]",
      },
    });
  }
  enqueueNikoJob(job.id);
  return prisma.nikoJob.findUnique({ where: { id: job.id } });
}

export function publicJobAsset(asset: Parameters<typeof publicAsset>[0]) {
  return publicAsset(asset);
}
