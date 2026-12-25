import { jsonError, jsonOk } from "@/lib/api";
import { prisma } from "@/lib/db";
import { getVideoProviderConfig, nikoSetupMessage } from "@/lib/niko/config";
import { ffmpegAvailable } from "@/lib/niko/ffmpeg";
import { guardNikoMutation } from "@/lib/niko/http";
import { enqueueNikoJob } from "@/lib/niko/jobs";
import { consumeQuota } from "@/lib/niko/quota";
import { checkNikoPrompt } from "@/lib/niko/safety";
import { parsePlugins } from "@/lib/niko/workspace";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  const guard = await guardNikoMutation(request, "videos", 16);
  if (guard.error || !guard.workspace) return guard.error!;
  if (!parsePlugins(guard.workspace.pluginsJson).video) {
    return jsonError("Video tools are turned off in Plugins.", 403);
  }
  const body = (await request.json().catch(() => ({}))) as {
    action?: string;
    prompt?: string;
    assetId?: string;
    extraAssetIds?: string[];
    audioAssetId?: string;
    start?: number;
    end?: number;
    width?: number;
    height?: number;
    srt?: string;
    projectId?: string;
    model?: string;
  };
  const action = body.action || "generate";

  if (action === "generate") {
    const safety = checkNikoPrompt(body.prompt || "");
    if (!safety.ok) return jsonError(safety.reason);
    const videoConfig = await getVideoProviderConfig(body.model);
    if (!videoConfig.configured) {
      return jsonError(videoConfig.setupMessage || nikoSetupMessage("video"), 503);
    }
    const quota = await consumeQuota(guard.workspace.id, guard.workspace.userId, "video");
    if (!quota.ok) return jsonError(quota.error, 429);
    const job = await prisma.nikoJob.create({
      data: {
        workspaceId: guard.workspace.id,
        type: "video-generate",
        status: "queued",
        progress: 0,
        inputJson: JSON.stringify(body),
      },
    });
    enqueueNikoJob(job.id);
    return jsonOk({ jobId: job.id });
  }

  if (action === "image-to-video") {
    if (!body.assetId) return jsonError("Upload or choose an image first.");
    const videoConfig = await getVideoProviderConfig(body.model);
    if (!videoConfig.configured) {
      return jsonError(videoConfig.setupMessage || nikoSetupMessage("video"), 503);
    }
    const owned = await prisma.nikoAsset.findFirst({
      where: { id: body.assetId, workspaceId: guard.workspace.id, kind: "image" },
    });
    if (!owned) return jsonError("That image is not in this workspace.", 404);
    const quota = await consumeQuota(guard.workspace.id, guard.workspace.userId, "video");
    if (!quota.ok) return jsonError(quota.error, 429);
    const job = await prisma.nikoJob.create({
      data: {
        workspaceId: guard.workspace.id,
        type: "image-to-video",
        status: "queued",
        progress: 0,
        inputJson: JSON.stringify(body),
      },
    });
    enqueueNikoJob(job.id);
    return jsonOk({ jobId: job.id });
  }

  if (!(await ffmpegAvailable())) {
    return jsonError("Video editing needs FFmpeg on the server. Ask an admin to finish setup.", 503);
  }
  if (!body.assetId) return jsonError("Upload a video first.");
  const owned = await prisma.nikoAsset.findFirst({
    where: { id: body.assetId, workspaceId: guard.workspace.id },
  });
  if (!owned) return jsonError("That video is not in this workspace.", 404);

  const job = await prisma.nikoJob.create({
    data: {
      workspaceId: guard.workspace.id,
      type: "video-edit",
      status: "queued",
      progress: 0,
      inputJson: JSON.stringify({ ...body, action }),
    },
  });
  enqueueNikoJob(job.id);
  return jsonOk({ jobId: job.id });
}
