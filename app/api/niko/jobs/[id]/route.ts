import { jsonError, jsonOk } from "@/lib/api";
import { prisma } from "@/lib/db";
import { publicAsset } from "@/lib/niko/assets";
import { guardNikoMutation, loadNikoWorkspace } from "@/lib/niko/http";
import { enqueueNikoJob, isNikoJobActive, retryNikoJob } from "@/lib/niko/jobs";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function jobPayload(workspaceId: string, id: string) {
  const job = await prisma.nikoJob.findFirst({ where: { id, workspaceId } });
  if (!job) return null;
  if (job.status === "queued") enqueueNikoJob(job.id);
  if (job.status === "running" && !isNikoJobActive(job.id)) {
    await prisma.nikoJob.update({ where: { id: job.id }, data: { status: "queued" } });
    enqueueNikoJob(job.id);
  }

  let asset = null;
  let progressKnown = false;
  if (job.outputJson) {
    const output = JSON.parse(job.outputJson) as { assetId?: string; progressKnown?: boolean };
    progressKnown = output.progressKnown === true;
    if (output.assetId) {
      const found = await prisma.nikoAsset.findFirst({
        where: { id: output.assetId, workspaceId },
      });
      if (found) asset = publicAsset(found);
    }
  } else if (job.type === "video-edit" || job.type === "image-animate") {
    progressKnown = job.progress > 0;
  } else if (job.progress > 0 && job.progress < 100) {
    progressKnown = true;
  }

  return {
    id: job.id,
    type: job.type,
    status: job.status,
    progress: progressKnown ? job.progress : 0,
    progressKnown,
    error: job.error,
    asset,
  };
}

export async function GET(_: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const loaded = await loadNikoWorkspace();
  if (loaded.error || !loaded.workspace) return loaded.error!;
  const job = await jobPayload(loaded.workspace.id, id);
  if (!job) return jsonError("Job not found.", 404);
  return jsonOk({ job });
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const guard = await guardNikoMutation(request, "jobs", 20);
  if (guard.error || !guard.workspace) return guard.error!;
  try {
    await retryNikoJob(id, guard.workspace.id);
    const job = await jobPayload(guard.workspace.id, id);
    if (!job) return jsonError("Job not found.", 404);
    return jsonOk({ job });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Could not retry that job.", 400);
  }
}
