import { prisma } from "@/lib/db";
import { randomToken } from "@/lib/security";
import { makeStorageKey, putObject } from "@/lib/niko/storage";

export async function saveNikoAsset(options: {
  workspaceId: string;
  kind: string;
  filename: string;
  mimeType: string;
  body: Buffer;
  chatId?: string | null;
  projectId?: string | null;
  width?: number | null;
  height?: number | null;
  durationMs?: number | null;
  source?: string | null;
  favorite?: boolean;
}) {
  const id = `na_${randomToken(12)}`;
  const storageKey = makeStorageKey(options.workspaceId, id, options.filename);
  await putObject(storageKey, options.body, options.mimeType);
  return prisma.nikoAsset.create({
    data: {
      id,
      workspaceId: options.workspaceId,
      chatId: options.chatId || null,
      projectId: options.projectId || null,
      kind: options.kind,
      filename: options.filename,
      mimeType: options.mimeType,
      storageKey,
      sizeBytes: options.body.length,
      width: options.width || null,
      height: options.height || null,
      durationMs: options.durationMs || null,
      source: options.source || "uploaded",
      favorite: options.favorite === true,
    },
  });
}

export function publicAsset(asset: {
  id: string;
  kind: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: Date;
  shareToken: string | null;
  projectId: string | null;
  chatId: string | null;
  favorite?: boolean;
  source?: string | null;
}) {
  const generated = asset.source === "generated" || /^niko-|^neko-/.test(asset.filename);
  return {
    id: asset.id,
    kind: asset.kind,
    filename: asset.filename,
    mimeType: asset.mimeType,
    sizeBytes: asset.sizeBytes,
    createdAt: asset.createdAt.toISOString(),
    shareToken: asset.shareToken,
    projectId: asset.projectId,
    chatId: asset.chatId,
    favorite: asset.favorite === true,
    source: generated ? "generated" : asset.source || "uploaded",
    url: `/api/niko/assets/${asset.id}/file`,
    downloadUrl: `/api/niko/assets/${asset.id}/file?download=1`,
  };
}
