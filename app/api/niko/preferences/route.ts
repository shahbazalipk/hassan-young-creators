import { jsonOk } from "@/lib/api";
import { prisma } from "@/lib/db";
import { guardNikoMutation } from "@/lib/niko/http";
import { getNikoSettings, parsePlugins } from "@/lib/niko/workspace";
import { loadNikoWorkspace } from "@/lib/niko/http";
import { publicProviderStatus } from "@/lib/niko/config";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const loaded = await loadNikoWorkspace();
  if (loaded.error || !loaded.workspace) return loaded.error!;
  const workspace = loaded.workspace;
  const settings = await getNikoSettings();
  return jsonOk({
    preferences: {
      customInstructions: workspace.customInstructions,
      preferredModel: workspace.preferredModel || settings.chatModel,
      language: workspace.language || "auto",
      theme: workspace.theme || "system",
      plugins: parsePlugins(workspace.pluginsJson),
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
    language?: string;
    theme?: string;
    plugins?: Record<string, boolean>;
  };
  const workspace = await prisma.nikoWorkspace.update({
    where: { id: guard.workspace.id },
    data: {
      customInstructions:
        body.customInstructions !== undefined ? body.customInstructions.slice(0, 2000) : undefined,
      preferredModel: body.preferredModel !== undefined ? body.preferredModel.slice(0, 80) : undefined,
      language: body.language !== undefined ? body.language.slice(0, 20) : undefined,
      theme: body.theme !== undefined ? body.theme.slice(0, 20) : undefined,
      pluginsJson: body.plugins ? JSON.stringify(parsePlugins(JSON.stringify(body.plugins))) : undefined,
    },
  });
  return jsonOk({
    preferences: {
      customInstructions: workspace.customInstructions,
      preferredModel: workspace.preferredModel,
      language: workspace.language,
      theme: workspace.theme,
      plugins: parsePlugins(workspace.pluginsJson),
    },
  });
}
