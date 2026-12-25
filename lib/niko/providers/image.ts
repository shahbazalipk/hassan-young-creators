import {
  friendlyProviderError,
  getHuggingfaceToken,
  getImageProviderConfig,
  nikoSetupMessage,
  providerAuthHeaders,
} from "@/lib/niko/config";

type GradioFile = { path?: string; url?: string };

function hfHeaders(apiKey: string): Record<string, string> {
  return apiKey ? { Authorization: `Bearer ${apiKey}`, "X-HF-Authorization": `Bearer ${apiKey}` } : {};
}

async function readGradioResult(response: Response): Promise<unknown> {
  const text = await response.text();
  if (/event:\s*error/i.test(text)) {
    const dataLine = text
      .split("\n")
      .map((line) => line.trim())
      .find((line) => line.startsWith("data:"));
    const payload = dataLine ? dataLine.slice(5).trim() : "";
    if (/ZeroGPU|quota/i.test(text) || payload === "null" || payload === "") {
      throw new Error("The free image editor has reached today's limit. Please try again later.");
    }
    throw new Error("The image editor could not finish that change. Please retry.");
  }
  const dataLine = text
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line.startsWith("data:"));
  if (!dataLine) throw new Error("The image editor returned an empty result.");
  return JSON.parse(dataLine.slice(5).trim());
}

async function uploadGradioImage(baseUrl: string, image: Buffer, apiKey: string): Promise<GradioFile> {
  const form = new FormData();
  form.set("files", new Blob([new Uint8Array(image)], { type: "image/png" }), "source.png");
  const res = await fetch(`${baseUrl}/gradio_api/upload`, {
    method: "POST",
    headers: hfHeaders(apiKey),
    body: form,
  });
  if (!res.ok) throw new Error("Could not upload the source image for editing.");
  const json = (await res.json()) as string[] | Array<{ path?: string }>;
  const first = Array.isArray(json) ? json[0] : null;
  const path = typeof first === "string" ? first : first?.path;
  if (!path) throw new Error("The image editor did not accept the source image.");
  return { path, url: `${baseUrl}/gradio_api/file=${path}` };
}

async function downloadGradioImage(baseUrl: string, file: GradioFile | undefined, apiKey: string): Promise<Buffer> {
  const url = file?.url || (file?.path ? `${baseUrl}/gradio_api/file=${file.path}` : "");
  if (!url) throw new Error("The image editor did not return a picture.");
  const res = await fetch(url, { headers: hfHeaders(apiKey) });
  if (!res.ok) throw new Error("Could not download the edited image.");
  const body = Buffer.from(await res.arrayBuffer());
  if (body.length < 1000) throw new Error("The image editor returned an empty picture.");
  return body;
}

async function callGradio(baseUrl: string, endpoint: string, data: unknown[], apiKey: string): Promise<unknown> {
  const submit = await fetch(`${baseUrl}/gradio_api/call/${endpoint}`, {
    method: "POST",
    headers: { ...hfHeaders(apiKey), "Content-Type": "application/json" },
    body: JSON.stringify({ data }),
  });
  if (!submit.ok) {
    const detail = await submit.text().catch(() => "");
    throw new Error(friendlyProviderError(submit.status, detail, "image"));
  }
  const eventId = ((await submit.json()) as { event_id?: string }).event_id;
  if (!eventId) throw new Error("The image editor did not start that job.");
  const result = await fetch(`${baseUrl}/gradio_api/call/${endpoint}/${eventId}`, {
    headers: hfHeaders(apiKey),
  });
  if (!result.ok) {
    const detail = await result.text().catch(() => "");
    throw new Error(friendlyProviderError(result.status, detail, "image"));
  }
  return readGradioResult(result);
}

async function editWithHuggingface(prompt: string, image: Buffer, apiKey: string): Promise<Buffer> {
  const qwenBase = "https://multimodalart-qwen-image-edit-fast.hf.space";
  try {
    const uploaded = await uploadGradioImage(qwenBase, image, apiKey);
    const payload = (await callGradio(
      qwenBase,
      "infer",
      [
        { path: uploaded.path, url: uploaded.url, orig_name: "source.png", meta: { _type: "gradio.FileData" } },
        prompt,
        0,
        true,
        1,
        8,
        false,
      ],
      apiKey
    )) as Array<GradioFile | number>;
    const file = payload?.[0] && typeof payload[0] === "object" ? payload[0] : undefined;
    return downloadGradioImage(qwenBase, file, apiKey);
  } catch (qwenError) {
    const pixBase = "https://timbrooks-instruct-pix2pix.hf.space";
    try {
      const uploaded = await uploadGradioImage(pixBase, image, apiKey);
      const payload = (await callGradio(
        pixBase,
        "generate",
        [
          { path: uploaded.path, url: uploaded.url, orig_name: "source.png", meta: { _type: "gradio.FileData" } },
          prompt,
          30,
          "Fix Seed",
          42,
          "Fix CFG",
          7.5,
          1.5,
        ],
        apiKey
      )) as Array<GradioFile | number | string>;
      const file = [...payload].reverse().find((item) => item && typeof item === "object") as GradioFile | undefined;
      return downloadGradioImage(pixBase, file, apiKey);
    } catch (pixError) {
      const qwenMessage = qwenError instanceof Error ? qwenError.message : "";
      const pixMessage = pixError instanceof Error ? pixError.message : "";
      if (/today's limit/i.test(qwenMessage) || /today's limit/i.test(pixMessage)) {
        throw new Error("The free image editor has reached today's limit. Please try again later.");
      }
      throw qwenError;
    }
  }
}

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

async function pollinationsImage(prompt: string, imageUrl?: string, model = "sana"): Promise<Buffer> {
  const params = new URLSearchParams({
    width: "768",
    height: "768",
    nologo: "true",
    model,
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
    return pollinationsImage(prompt, undefined, config.model || "sana");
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

async function editWithPollinations(prompt: string, image: Buffer, imageUrl: string | undefined, apiKey: string): Promise<Buffer> {
  if (apiKey) {
    const form = new FormData();
    form.set("prompt", prompt);
    form.set("model", "black-forest-labs/flux.1-kontext-pro");
    form.set("response_format", "b64_json");
    form.set("image", new Blob([new Uint8Array(image)], { type: "image/png" }), "image.png");
    const res = await fetch("https://gen.pollinations.ai/v1/images/edits", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
    });
    if (res.ok) {
      return readImageBytes((await res.json()) as { data?: Array<{ b64_json?: string; url?: string }> });
    }
    if (imageUrl) {
      const params = new URLSearchParams({
        model: "kontext",
        image: imageUrl,
        nologo: "true",
        width: "768",
        height: "768",
      });
      const keyed = await fetch(
        `https://gen.pollinations.ai/image/${encodeURIComponent(prompt)}?${params.toString()}`,
        { headers: { Authorization: `Bearer ${apiKey}`, Accept: "image/*" } }
      );
      const type = keyed.headers.get("content-type") || "";
      const body = Buffer.from(await keyed.arrayBuffer());
      if (keyed.ok && type.startsWith("image/") && body.length > 1000) return body;
    }
    const detail = await res.text().catch(() => "");
    throw new Error(friendlyProviderError(res.status, detail, "image"));
  }
  throw new Error("The image editor could not use that photo. Please retry.");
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
    const pollinationsKey = String(process.env.POLLINATIONS_API_KEY || "").trim();
    const hfToken = await getHuggingfaceToken();
    const errors: string[] = [];
    if (hfToken) {
      try {
        return await editWithHuggingface(options.prompt, options.image, hfToken);
      } catch (error) {
        errors.push(error instanceof Error ? error.message : "Hugging Face edit failed.");
      }
    }
    if (pollinationsKey) {
      try {
        return await editWithPollinations(options.prompt, options.image, options.publicImageUrl, pollinationsKey);
      } catch (error) {
        errors.push(error instanceof Error ? error.message : "Pollinations edit failed.");
      }
    }
    try {
      return await editWithHuggingface(options.prompt, options.image, hfToken);
    } catch (error) {
      const message = error instanceof Error ? error.message : "The image editor could not finish that change.";
      if (/today's limit|quota|ZeroGPU/i.test(message) || errors.some((item) => /today's limit|quota/i.test(item))) {
        throw new Error("The free image editor has reached today's limit. Please try again later.");
      }
      throw error;
    }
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
