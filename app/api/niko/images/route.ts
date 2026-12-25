import { jsonError, jsonOk } from "@/lib/api";
import { prisma } from "@/lib/db";
import { publicAsset, saveNikoAsset } from "@/lib/niko/assets";
import { getImageProviderConfig, nikoSetupMessage } from "@/lib/niko/config";
import { guardNikoMutation } from "@/lib/niko/http";
import { applyMask, removeSimpleBackground, resizeImage, stylizeLocal } from "@/lib/niko/image-edit";
import { consumeQuota } from "@/lib/niko/quota";
import { checkNikoPrompt } from "@/lib/niko/safety";
import { editProviderImage, generateProviderImage } from "@/lib/niko/providers/image";
import { getObject } from "@/lib/niko/storage";
import { parsePlugins } from "@/lib/niko/workspace";
import { prisma as db } from "@/lib/db";
import { enqueueNikoJob } from "@/lib/niko/jobs";
import { randomToken } from "@/lib/security";
import sharp from "sharp";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function loadOwnedAsset(workspaceId: string, assetId: string) {
  const asset = await prisma.nikoAsset.findFirst({ where: { id: assetId, workspaceId } });
  if (!asset) throw new Error("That image is not in this workspace.");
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

export async function POST(request: Request) {
  const guard = await guardNikoMutation(request, "images", 20);
  if (guard.error || !guard.workspace) return guard.error!;
  if (!parsePlugins(guard.workspace.pluginsJson).images) {
    return jsonError("Image tools are turned off in Plugins.", 403);
  }
  const body = (await request.json().catch(() => ({}))) as {
    action?: string;
    prompt?: string;
    assetId?: string;
    maskAssetId?: string;
    width?: number;
    height?: number;
    style?: string;
    projectId?: string;
    model?: string;
  };
  const action = body.action || "generate";

  try {
    if (action === "generate") {
      const safety = checkNikoPrompt(body.prompt || "");
      if (!safety.ok) return jsonError(safety.reason);
      const imageConfig = await getImageProviderConfig(body.model);
      if (!imageConfig.configured) {
        return jsonError(imageConfig.setupMessage || nikoSetupMessage("image"), 503);
      }
      const quota = await consumeQuota(guard.workspace.id, guard.workspace.userId, "image");
      if (!quota.ok) return jsonError(quota.error, 429);
      const image = await asPng(await generateProviderImage(body.prompt || "", body.model));
      const asset = await saveNikoAsset({
        workspaceId: guard.workspace.id,
        kind: "image",
        filename: "neko-image.png",
        mimeType: "image/png",
        body: image,
        projectId: body.projectId || null,
        source: "generated",
      });
      return jsonOk({ asset: publicAsset(asset) });
    }

    if (action === "animate") {
      if (!body.assetId && body.prompt) {
        const safety = checkNikoPrompt(body.prompt);
        if (!safety.ok) return jsonError(safety.reason);
        const imageConfig = await getImageProviderConfig(body.model);
        if (!imageConfig.configured) {
          return jsonError(imageConfig.setupMessage || nikoSetupMessage("image"), 503);
        }
      }
      if (!body.assetId && !body.prompt) {
        return jsonError("Upload an image or enter a prompt to animate.");
      }
      const job = await db.nikoJob.create({
        data: {
          workspaceId: guard.workspace.id,
          type: "image-animate",
          status: "queued",
          progress: 0,
          inputJson: JSON.stringify(body),
        },
      });
      enqueueNikoJob(job.id);
      return jsonOk({ jobId: job.id });
    }

    if (!body.assetId) return jsonError("Upload or choose an image first.");
    const source = await loadOwnedAsset(guard.workspace.id, body.assetId);
    let output: Buffer;
    let filename = "niko-edit.png";

    if (action === "resize") {
      output = await resizeImage(source.body, Number(body.width || 512), Number(body.height || 512));
      filename = "niko-resized.png";
    } else if (action === "mask") {
      if (!body.maskAssetId) return jsonError("Upload a mask image first.");
      const mask = await loadOwnedAsset(guard.workspace.id, body.maskAssetId);
      output = await applyMask(source.body, mask.body);
      filename = "niko-masked.png";
    } else if (action === "background") {
      output = await removeSimpleBackground(source.body);
      filename = "niko-cutout.png";
    } else if (action === "style") {
      const style = body.style || body.prompt || "vivid";
      const safety = checkNikoPrompt(style, 200);
      if (!safety.ok) return jsonError(safety.reason);
      const imageConfig = await getImageProviderConfig(body.model);
      if (imageConfig.configured && body.prompt) {
        output = await asPng(
          await editProviderImage({
            prompt: body.prompt,
            image: source.body,
            model: body.model,
            publicImageUrl: await publicImageUrl(source.asset),
          })
        );
      } else {
        output = await stylizeLocal(source.body, style);
      }
      filename = "niko-style.png";
    } else if (action === "edit") {
      const safety = checkNikoPrompt(body.prompt || "");
      if (!safety.ok) return jsonError(safety.reason);
      const imageConfig = await getImageProviderConfig(body.model);
      if (!imageConfig.configured) {
        return jsonError(imageConfig.setupMessage || nikoSetupMessage("image"), 503);
      }
      let mask: Buffer | undefined;
      if (body.maskAssetId) {
        mask = (await loadOwnedAsset(guard.workspace.id, body.maskAssetId)).body;
      }
      output = await asPng(
        await editProviderImage({
          prompt: body.prompt || "",
          image: source.body,
          mask,
          model: body.model,
          publicImageUrl: await publicImageUrl(source.asset),
        })
      );
      filename = "niko-edited.png";
    } else {
      return jsonError("Unknown image action.");
    }

    const asset = await saveNikoAsset({
      workspaceId: guard.workspace.id,
      kind: "image",
      filename,
      mimeType: "image/png",
      body: output,
      projectId: body.projectId || null,
      source: "generated",
    });
    return jsonOk({ asset: publicAsset(asset) });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Image request failed.", 502);
  }
}
