import { jsonOk } from "@/lib/api";
import { prisma } from "@/lib/db";
import { guardNikoMutation, requireNikoWorkspace } from "@/lib/niko/http";
import { getNikoSettings } from "@/lib/niko/workspace";
import { publicProviderStatus } from "@/lib/niko/config";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const workspace = await requireNikoWorkspace();
  const settings = await getNikoSettings();
  return jsonOk({
    preferences: {
      customInstructions: workspace.customInstructions,
      preferredModel: workspace.preferredModel || settings.chatModel,
    },
    features: {
      voiceEnabled: settings.voiceEnabled,
      uploadsEnabled: settings.uploadsEnabled,
      ttsEnabled: settings.ttsEnabled,
    },
    providers: await publicProviderStatus(),
  });
}

export async function PATCH(request: Request) {
  const guard = await guardNikoMutation(request, "preferences", 20);
  if (guard.error || !guard.workspace) return guard.error!;
  const body = (await request.json().catch(() => ({}))) as {
    customInstructions?: string;
    preferredModel?: string;
  };
  const workspace = await prisma.nikoWorkspace.update({
    where: { id: guard.workspace.id },
    data: {
      customInstructions:
        body.customInstructions !== undefined ? body.customInstructions.slice(0, 2000) : undefined,
      preferredModel: body.preferredModel !== undefined ? body.preferredModel.slice(0, 80) : undefined,
    },
  });
  return jsonOk({
    preferences: {
      customInstructions: workspace.customInstructions,
      preferredModel: workspace.preferredModel,
    },
  });
}
