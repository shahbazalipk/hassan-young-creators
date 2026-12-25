import { jsonError, requireCsrf } from "@/lib/api";
import { rateLimit } from "@/lib/rate-limit";
import { getOrCreateWorkspace, NicoSignInRequired } from "@/lib/niko/workspace";

export async function requireNikoWorkspace() {
  try {
    return await getOrCreateWorkspace();
  } catch (error) {
    const auth = nikoAuthError(error);
    if (auth) throw error;
    throw error;
  }
}

export async function loadNikoWorkspace() {
  try {
    return { workspace: await getOrCreateWorkspace(), error: null };
  } catch (error) {
    const auth = nikoAuthError(error);
    if (auth) return { workspace: null, error: auth };
    throw error;
  }
}

export function nikoAuthError(error: unknown) {
  if (error instanceof NicoSignInRequired) {
    return jsonError("Please sign in to use Nico AI.", 401);
  }
  return null;
}

export async function guardNikoMutation(request: Request, bucket: string, limit = 30) {
  const csrf = request.headers.get("x-csrf-token");
  const csrfError = requireCsrf(csrf);
  if (csrfError) return { error: csrfError, workspace: null };

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const limited = await rateLimit(`niko:${bucket}:${ip}`, limit, 15 * 60 * 1000);
  if (!limited.ok) {
    return {
      error: jsonError("Too many Nico AI requests. Please wait and retry.", 429),
      workspace: null,
    };
  }

  try {
    const workspace = await getOrCreateWorkspace();
    return { error: null, workspace };
  } catch (error) {
    const auth = nikoAuthError(error);
    if (auth) return { error: auth, workspace: null };
    throw error;
  }
}
