import { jsonError, jsonOk } from "@/lib/api";
import { loadNikoWorkspace } from "@/lib/niko/http";
import { searchWeb } from "@/lib/niko/search";
import { parsePlugins } from "@/lib/niko/workspace";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const loaded = await loadNikoWorkspace();
  if (loaded.error || !loaded.workspace) return loaded.error!;
  const plugins = parsePlugins(loaded.workspace.pluginsJson);
  if (!plugins.webSearch) return jsonError("Web search is turned off in Plugins.", 403);
  const q = new URL(request.url).searchParams.get("q") || "";
  const results = await searchWeb(q);
  return jsonOk({ results });
}
