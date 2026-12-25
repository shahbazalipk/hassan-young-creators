import { jsonOk, requireAdminApi, requireCsrf } from "@/lib/api";
import { prisma } from "@/lib/db";
import { publicProviderStatus } from "@/lib/niko/config";
import { loadNikoWorkspace } from "@/lib/niko/http";
import { getNikoSettings } from "@/lib/niko/workspace";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const loaded = await loadNikoWorkspace();
  if (loaded.error || !loaded.workspace) return loaded.error!;
  const settings = await getNikoSettings();
  return jsonOk({
    settings: {
      chatModel: settings.chatModel,
      imageModel: settings.imageModel,
      videoModel: settings.videoModel,
      chatProvider: settings.chatProvider,
      imageProvider: settings.imageProvider,
      videoProvider: settings.videoProvider,
    },
    providers: await publicProviderStatus(),
  });
}

export async function PATCH(request: Request) {
  const admin = await requireAdminApi();
  if (admin.response) return admin.response;
  const csrfError = requireCsrf(request.headers.get("x-csrf-token"));
  if (csrfError) return csrfError;

  const body = (await request.json().catch(() => ({}))) as {
    chatModel?: string;
    imageModel?: string;
    videoModel?: string;
  };
  const settings = await prisma.nikoSetting.upsert({
    where: { id: "default" },
    create: {
      id: "default",
      chatModel: (body.chatModel || "").slice(0, 80),
      imageModel: (body.imageModel || "").slice(0, 80),
      videoModel: (body.videoModel || "").slice(0, 80),
    },
    update: {
      chatModel: body.chatModel !== undefined ? body.chatModel.slice(0, 80) : undefined,
      imageModel: body.imageModel !== undefined ? body.imageModel.slice(0, 80) : undefined,
      videoModel: body.videoModel !== undefined ? body.videoModel.slice(0, 80) : undefined,
    },
  });
  return jsonOk({
    settings: {
      chatModel: settings.chatModel,
      imageModel: settings.imageModel,
      videoModel: settings.videoModel,
    },
  });
}
