import { prisma } from "@/lib/db";
import { getObject } from "@/lib/niko/storage";
import { saveNikoAsset } from "@/lib/niko/assets";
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
import { generateProviderImage } from "@/lib/niko/providers/image";

async function setJob(
  id: string,
  data: { status?: string; progress?: number; outputJson?: string; error?: string }
) {
  await prisma.nikoJob.update({ where: { id }, data });
}

async function loadAssetBuffer(workspaceId: string, assetId: string) {
  const asset = await prisma.nikoAsset.findFirst({ where: { id: assetId, workspaceId } });
  if (!asset) throw new Error("That file is not in this workspace.");
  return { asset, body: await getObject(asset.storageKey) };
}

export async function processNikoJob(jobId: string): Promise<void> {
  const job = await prisma.nikoJob.findUnique({ where: { id: jobId } });
  if (!job || job.status === "succeeded") return;

  await setJob(jobId, { status: "running", progress: 8, error: undefined });
  const input = JSON.parse(job.inputJson) as Record<string, unknown>;

  try {
    if (job.type === "video-generate" || job.type === "image-to-video") {
      const prompt = String(input.prompt || (job.type === "image-to-video" ? "Bring this picture to life with gentle natural motion" : ""));
      let image: Buffer | undefined;
      if (typeof input.assetId === "string" && input.assetId) {
        image = (await loadAssetBuffer(job.workspaceId, input.assetId)).body;
      }
      await setJob(jobId, { progress: 20 });
      const body = await generateProviderVideo({
        prompt,
        image,
        model: String(input.model || ""),
      });
      const asset = await saveNikoAsset({
        workspaceId: job.workspaceId,
        kind: "video",
        filename: job.type === "image-to-video" ? "niko-image-video.mp4" : "niko-video.mp4",
        mimeType: "video/mp4",
        body,
        projectId: typeof input.projectId === "string" ? input.projectId : null,
        chatId: typeof input.chatId === "string" ? input.chatId : null,
        source: "generated",
      });
      await setJob(jobId, {
        status: "succeeded",
        progress: 100,
        outputJson: JSON.stringify({ assetId: asset.id }),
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
      await setJob(jobId, { progress: 40 });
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
        chatId: typeof input.chatId === "string" ? input.chatId : null,
        source: "generated",
      });
      await setJob(jobId, {
        status: "succeeded",
        progress: 100,
        outputJson: JSON.stringify({ assetId: asset.id }),
      });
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
        output = await addSubtitles(body, String(input.srt || "1\n00:00:00,000 --> 00:00:02,000\nHello from Neko AI\n"), onProgress);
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
        outputJson: JSON.stringify({ assetId: asset.id }),
      });
      return;
    }

    throw new Error("Unknown background job.");
  } catch (error) {
    await setJob(jobId, {
      status: "failed",
      error: error instanceof Error ? error.message : "The job failed.",
    });
  }
}

export function enqueueNikoJob(jobId: string) {
  void processNikoJob(jobId);
}
