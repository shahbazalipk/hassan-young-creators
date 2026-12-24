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
}) {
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
    url: `/api/niko/assets/${asset.id}/file`,
    downloadUrl: `/api/niko/assets/${asset.id}/file?download=1`,
  };
}
