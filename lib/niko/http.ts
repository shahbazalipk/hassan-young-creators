import { jsonError, requireCsrf } from "@/lib/api";
import { rateLimit } from "@/lib/rate-limit";
import { getOrCreateWorkspace } from "@/lib/niko/workspace";

export async function requireNikoWorkspace() {
  const workspace = await getOrCreateWorkspace();
  return workspace;
}

export async function guardNikoMutation(request: Request, bucket: string, limit = 30) {
  const csrf = request.headers.get("x-csrf-token");
  const csrfError = requireCsrf(csrf);
  if (csrfError) return { error: csrfError, workspace: null };

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const limited = await rateLimit(`niko:${bucket}:${ip}`, limit, 15 * 60 * 1000);
  if (!limited.ok) {
    return {
      error: jsonError("Too many Niko AI requests. Please wait and retry.", 429),
      workspace: null,
    };
  }

  const workspace = await getOrCreateWorkspace();
  return { error: null, workspace };
}
