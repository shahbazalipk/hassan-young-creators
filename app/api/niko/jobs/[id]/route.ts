import { jsonError, jsonOk } from "@/lib/api";
import { prisma } from "@/lib/db";
import { publicAsset } from "@/lib/niko/assets";
import { requireNikoWorkspace } from "@/lib/niko/http";
import { enqueueNikoJob } from "@/lib/niko/jobs";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(_: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const workspace = await requireNikoWorkspace();
  const job = await prisma.nikoJob.findFirst({ where: { id, workspaceId: workspace.id } });
  if (!job) return jsonError("Job not found.", 404);
  if (job.status === "queued") enqueueNikoJob(job.id);

  let asset = null;
  if (job.outputJson) {
    const output = JSON.parse(job.outputJson) as { assetId?: string };
    if (output.assetId) {
      const found = await prisma.nikoAsset.findFirst({
        where: { id: output.assetId, workspaceId: workspace.id },
      });
      if (found) asset = publicAsset(found);
    }
  }

  return jsonOk({
    job: {
      id: job.id,
      type: job.type,
      status: job.status,
      progress: job.progress,
      error: job.error,
      asset,
    },
  });
}
