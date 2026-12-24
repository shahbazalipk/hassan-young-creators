import {
  friendlyProviderError,
  getImageProviderConfig,
  nikoSetupMessage,
  providerAuthHeaders,
} from "@/lib/niko/config";

async function readImageBytes(payload: {
  data?: Array<{ b64_json?: string; url?: string }>;
}): Promise<Buffer> {
  const first = payload.data?.[0];
  if (first?.b64_json) return Buffer.from(first.b64_json, "base64");
  if (first?.url) {
    const res = await fetch(first.url);
    if (!res.ok) throw new Error("Could not download the generated image.");
    return Buffer.from(await res.arrayBuffer());
  }
  throw new Error("The image provider returned an empty result.");
}

async function pollinationsImage(prompt: string, imageUrl?: string): Promise<Buffer> {
  const params = new URLSearchParams({
    width: "768",
    height: "768",
    nologo: "true",
    seed: String(Math.floor(Math.random() * 2147483647)),
  });
  if (imageUrl) params.set("image", imageUrl);
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?${params.toString()}`;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const res = await fetch(url, {
      headers: {
        Accept: "image/*",
        "User-Agent": "Mozilla/5.0 (compatible; HassaanFunLab-NicoAI/1.0)",
      },
    });
    const type = res.headers.get("content-type") || "";
    const body = Buffer.from(await res.arrayBuffer());
    if (res.ok && type.startsWith("image/") && body.length > 1000) {
      return body;
    }
    const retryAfter = Number(res.headers.get("retry-after") || "0");
    if ((res.status === 402 || res.status === 429) && attempt < 2) {
      const waitMs = Math.min(50_000, Math.max(5_000, (retryAfter || 45) * 1000));
      await new Promise((resolve) => setTimeout(resolve, waitMs));
      continue;
    }
    throw new Error(friendlyProviderError(res.status, body.toString("utf8").slice(0, 300), "image"));
  }
  throw new Error(friendlyProviderError(402, "FREE_LIMIT", "image"));
}

export async function generateProviderImage(prompt: string, model?: string): Promise<Buffer> {
  const config = await getImageProviderConfig(model);
  if (!config.configured) throw new Error(config.setupMessage || nikoSetupMessage("image"));

  if (config.adapter === "pollinations-image") {
    return pollinationsImage(prompt);
  }

  const res = await fetch(`${config.baseUrl}/images/generations`, {
    method: "POST",
    headers: {
      ...providerAuthHeaders(config.apiKey),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: config.model,
      prompt,
      size: "1024x1024",
      response_format: "b64_json",
    }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(friendlyProviderError(res.status, detail, "image"));
  }
  return readImageBytes((await res.json()) as { data?: Array<{ b64_json?: string; url?: string }> });
}

export async function editProviderImage(options: {
  prompt: string;
  image: Buffer;
  mask?: Buffer;
  model?: string;
  publicImageUrl?: string;
}): Promise<Buffer> {
  const config = await getImageProviderConfig(options.model);
  if (!config.configured) throw new Error(config.setupMessage || nikoSetupMessage("image"));

  if (config.adapter === "pollinations-image") {
    if (!options.publicImageUrl) {
      throw new Error("The image editor needs a reachable source image. Please retry.");
    }
    return pollinationsImage(options.prompt, options.publicImageUrl);
  }

  const form = new FormData();
  form.set("model", config.model);
  form.set("prompt", options.prompt);
  form.set("response_format", "b64_json");
  form.set("image", new Blob([new Uint8Array(options.image)], { type: "image/png" }), "image.png");
  if (options.mask) {
    form.set("mask", new Blob([new Uint8Array(options.mask)], { type: "image/png" }), "mask.png");
  }

  const res = await fetch(`${config.baseUrl}/images/edits`, {
    method: "POST",
    headers: providerAuthHeaders(config.apiKey),
    body: form,
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(friendlyProviderError(res.status, detail, "image"));
  }
  return readImageBytes((await res.json()) as { data?: Array<{ b64_json?: string; url?: string }> });
}
