import { getImageProviderConfig, nikoSetupMessage } from "@/lib/niko/config";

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

export async function generateProviderImage(prompt: string, model?: string): Promise<Buffer> {
  const config = getImageProviderConfig(model);
  if (!config.configured) throw new Error(nikoSetupMessage("image"));

  const res = await fetch(`${config.baseUrl}/images/generations`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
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
    throw new Error("The image provider could not generate that picture. Please retry.");
  }
  return readImageBytes((await res.json()) as { data?: Array<{ b64_json?: string; url?: string }> });
}

export async function editProviderImage(options: {
  prompt: string;
  image: Buffer;
  mask?: Buffer;
  model?: string;
}): Promise<Buffer> {
  const config = getImageProviderConfig(options.model);
  if (!config.configured) throw new Error(nikoSetupMessage("image"));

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
    headers: { Authorization: `Bearer ${config.apiKey}` },
    body: form,
  });
  if (!res.ok) {
    throw new Error("The image provider could not edit that picture. Please retry.");
  }
  return readImageBytes((await res.json()) as { data?: Array<{ b64_json?: string; url?: string }> });
}
