import { jsonError, jsonOk } from "@/lib/api";
import { saveNikoAsset, publicAsset } from "@/lib/niko/assets";
import { guardNikoMutation } from "@/lib/niko/http";
import { prepareImageForModel } from "@/lib/niko/image-edit";
import { checkNikoPrompt } from "@/lib/niko/safety";
import { getNikoSettings, parsePlugins } from "@/lib/niko/workspace";
import sharp from "sharp";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const DOC_TYPES = new Set([
  "text/plain",
  "text/markdown",
  "text/csv",
  "application/json",
  "application/pdf",
]);
const VIDEO_TYPES = new Set(["video/mp4", "video/webm", "video/quicktime"]);
const AUDIO_TYPES = new Set(["audio/mpeg", "audio/mp3", "audio/wav", "audio/x-wav", "audio/mp4"]);

export async function POST(request: Request) {
  const guard = await guardNikoMutation(request, "upload", 30);
  if (guard.error || !guard.workspace) return guard.error!;
  const settings = await getNikoSettings();
  if (!settings.uploadsEnabled) return jsonError("File uploads are turned off in Nico AI settings.");
  if (!parsePlugins(guard.workspace.pluginsJson).uploads) {
    return jsonError("File uploads are turned off in Plugins.", 403);
  }

  try {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return jsonError("Please choose a file to upload.");

    const nameCheck = checkNikoPrompt(file.name || "upload", 180);
    if (!nameCheck.ok) return jsonError("Please rename that file and try again.");

    const mime = file.type || "application/octet-stream";
    const buffer = Buffer.from(await file.arrayBuffer());
    let kind = "";
    let max = 0;
    if (IMAGE_TYPES.has(mime) || /\.(jpe?g|png|webp|gif)$/i.test(file.name)) {
      kind = "image";
      max = 20 * 1024 * 1024;
    } else if (DOC_TYPES.has(mime) || /\.(txt|md|csv|json|pdf)$/i.test(file.name)) {
      kind = "document";
      max = 5 * 1024 * 1024;
    } else if (VIDEO_TYPES.has(mime) || /\.(mp4|webm|mov)$/i.test(file.name)) {
      kind = "video";
      max = 50 * 1024 * 1024;
    } else if (AUDIO_TYPES.has(mime) || /\.(mp3|wav|m4a)$/i.test(file.name)) {
      kind = "audio";
      max = 15 * 1024 * 1024;
    } else {
      return jsonError("Please upload an image, document, video, or audio file.");
    }
    if (buffer.length > max) return jsonError("That file is too large for Nico AI.");

    let width: number | null = null;
    let height: number | null = null;
    let body: Buffer = buffer;
    let storedMime = mime;
    let filename = file.name || `upload.${kind}`;

    if (kind === "image") {
      body = await prepareImageForModel(buffer, 1280);
      const meta = await sharp(body).metadata();
      width = meta.width || null;
      height = meta.height || null;
      storedMime = "image/png";
      filename = filename.replace(/\.[^.]+$/, "") + ".png";
    }

    const asset = await saveNikoAsset({
      workspaceId: guard.workspace.id,
      kind,
      filename,
      mimeType: storedMime,
      body,
      width,
      height,
      projectId: typeof form.get("projectId") === "string" ? String(form.get("projectId")) : null,
      chatId: typeof form.get("chatId") === "string" ? String(form.get("chatId")) : null,
      source: "uploaded",
    });

    return jsonOk({ asset: publicAsset(asset) });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Upload failed. Please try again.", 400);
  }
}
