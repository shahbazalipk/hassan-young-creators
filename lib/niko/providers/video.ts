import {
  friendlyProviderError,
  getVideoProviderConfig,
  nikoSetupMessage,
  providerAuthHeaders,
} from "@/lib/niko/config";

type VideoJobResponse = {
  id?: string;
  status?: string;
  url?: string;
  output?: { url?: string };
  error?: string;
};

type GradioFile = {
  path?: string;
  url?: string;
};

function videoUrl(base: string, path: string): string {
  return `${base.replace(/\/$/, "")}${path}`;
}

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
    if (/ZeroGPU|quota/i.test(payload) || /ZeroGPU|quota/i.test(text) || payload === "null" || payload === "") {
      throw new Error("The free video service has reached today's limit. Please try again later.");
    }
    throw new Error("The video provider could not finish that clip. Please retry.");
  }
  const dataLine = text
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line.startsWith("data:"));
  if (!dataLine) throw new Error("The video provider returned an empty result.");
  return JSON.parse(dataLine.slice(5).trim());
}

async function downloadGradioVideo(baseUrl: string, file: GradioFile | undefined, apiKey: string): Promise<Buffer> {
  const url = file?.url || (file?.path ? `${baseUrl}/gradio_api/file=${file.path}` : "");
  if (!url) throw new Error("The video provider did not return a video file.");
  const res = await fetch(url, { headers: hfHeaders(apiKey) });
  if (!res.ok) throw new Error("Could not download the generated video.");
  const body = Buffer.from(await res.arrayBuffer());
  if (body.length < 1000) throw new Error("The video provider returned an empty clip.");
  return body;
}

async function uploadGradioImage(baseUrl: string, image: Buffer, apiKey: string): Promise<GradioFile> {
  const form = new FormData();
  form.set("files", new Blob([new Uint8Array(image)], { type: "image/png" }), "source.png");
  const res = await fetch(`${baseUrl}/gradio_api/upload`, {
    method: "POST",
    headers: hfHeaders(apiKey),
    body: form,
  });
  if (!res.ok) throw new Error("Could not upload the source image for video generation.");
  const json = (await res.json()) as string[] | Array<{ path?: string }>;
  const first = Array.isArray(json) ? json[0] : null;
  const path = typeof first === "string" ? first : first?.path;
  if (!path) throw new Error("The video provider did not accept the source image.");
  return { path, url: `${baseUrl}/gradio_api/file=${path}` };
}

async function generateHuggingfaceVideo(options: {
  prompt: string;
  image?: Buffer;
  apiKey: string;
  baseUrl: string;
}): Promise<Buffer> {
  const endpoint = options.image ? "image_to_video" : "text_to_video";
  const uploaded = options.image ? await uploadGradioImage(options.baseUrl, options.image, options.apiKey) : null;
  const submit = await fetch(`${options.baseUrl}/gradio_api/call/${endpoint}`, {
    method: "POST",
    headers: {
      ...hfHeaders(options.apiKey),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      data: [
        options.prompt,
        "worst quality, inconsistent motion, blurry, jittery, distorted",
        uploaded
          ? { path: uploaded.path, url: uploaded.url, orig_name: "source.png", meta: { _type: "gradio.FileData" } }
          : null,
        null,
        512,
        704,
        options.image ? "image-to-video" : "text-to-video",
        2,
        9,
        42,
        true,
        1,
        false,
      ],
    }),
  });
  if (!submit.ok) {
    const detail = await submit.text().catch(() => "");
    throw new Error(friendlyProviderError(submit.status, detail, "video"));
  }
  const eventId = ((await submit.json()) as { event_id?: string }).event_id;
  if (!eventId) throw new Error("The video provider did not start that job.");

  const result = await fetch(`${options.baseUrl}/gradio_api/call/${endpoint}/${eventId}`, {
    headers: hfHeaders(options.apiKey),
  });
  if (!result.ok) {
    const detail = await result.text().catch(() => "");
    throw new Error(friendlyProviderError(result.status, detail, "video"));
  }
  const payload = (await readGradioResult(result)) as Array<{ video?: GradioFile } | GradioFile | number>;
  const first = payload?.[0];
  const video =
    first && typeof first === "object"
      ? "video" in first && first.video
        ? first.video
        : (first as GradioFile)
      : undefined;
  return downloadGradioVideo(options.baseUrl, video, options.apiKey);
}

async function generateLtx25Video(options: {
  prompt: string;
  image?: Buffer;
  apiKey: string;
}): Promise<Buffer> {
  const baseUrl = "https://lightricks-ltx-2-5.hf.space";
  const uploaded = options.image ? await uploadGradioImage(baseUrl, options.image, options.apiKey) : null;
  const submit = await fetch(`${baseUrl}/gradio_api/call/run`, {
    method: "POST",
    headers: {
      ...hfHeaders(options.apiKey),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      data: [
        options.prompt,
        uploaded
          ? { path: uploaded.path, url: uploaded.url, orig_name: "source.png", meta: { _type: "gradio.FileData" } }
          : null,
        512,
        768,
        2,
        42,
        "conv",
        false,
        true,
        false,
      ],
    }),
  });
  if (!submit.ok) {
    const detail = await submit.text().catch(() => "");
    throw new Error(friendlyProviderError(submit.status, detail, "video"));
  }
  const eventId = ((await submit.json()) as { event_id?: string }).event_id;
  if (!eventId) throw new Error("The video provider did not start that job.");
  const result = await fetch(`${baseUrl}/gradio_api/call/run/${eventId}`, {
    headers: hfHeaders(options.apiKey),
  });
  if (!result.ok) {
    const detail = await result.text().catch(() => "");
    throw new Error(friendlyProviderError(result.status, detail, "video"));
  }
  const payload = (await readGradioResult(result)) as Array<GradioFile | string | number>;
  const video = payload?.[0] && typeof payload[0] === "object" ? payload[0] : undefined;
  return downloadGradioVideo(baseUrl, video, options.apiKey);
}

async function generatePollinationsVideo(prompt: string, apiKey: string, model: string): Promise<Buffer> {
  const url = `https://gen.pollinations.ai/video/${encodeURIComponent(prompt)}?model=${encodeURIComponent(model)}&duration=4`;
  const res = await fetch(url, { headers: providerAuthHeaders(apiKey) });
  const type = res.headers.get("content-type") || "";
  if (!res.ok || !type.includes("video")) {
    const detail = await res.text().catch(() => "");
    throw new Error(friendlyProviderError(res.status, detail, "video"));
  }
  return Buffer.from(await res.arrayBuffer());
}

export async function generateProviderVideo(options: {
  prompt: string;
  image?: Buffer;
  model?: string;
}): Promise<Buffer> {
  const config = await getVideoProviderConfig(options.model);
  if (!config.configured) throw new Error(config.setupMessage || nikoSetupMessage("video"));

  if (config.adapter === "huggingface-ltx") {
    try {
      return await generateHuggingfaceVideo({
        prompt: options.prompt,
        image: options.image,
        apiKey: config.apiKey,
        baseUrl: config.baseUrl,
      });
    } catch (error) {
      try {
        return await generateLtx25Video({
          prompt: options.prompt,
          image: options.image,
          apiKey: config.apiKey,
        });
      } catch {
        throw error;
      }
    }
  }
  if (config.adapter === "pollinations-video") {
    return generatePollinationsVideo(options.prompt, config.apiKey, config.model);
  }

  const jobId = await startProviderVideo(options.prompt, options.model);
  for (let i = 0; i < 40; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 3000));
    const poll = await pollProviderVideo(jobId);
    if (poll.status === "failed") throw new Error(poll.error || "Video generation failed.");
    if (poll.status === "succeeded" && poll.url) {
      return downloadProviderVideo(poll.url);
    }
  }
  throw new Error("Video generation timed out. Please retry.");
}

export async function startProviderVideo(prompt: string, model?: string): Promise<string> {
  const config = await getVideoProviderConfig(model);
  if (!config.configured) throw new Error(config.setupMessage || nikoSetupMessage("video"));

  const res = await fetch(videoUrl(config.baseUrl, "/videos/generations"), {
    method: "POST",
    headers: {
      ...providerAuthHeaders(config.apiKey),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ model: config.model, prompt }),
  });
  if (!res.ok) {
    throw new Error("The video provider could not start that job. Please retry.");
  }
  const json = (await res.json()) as VideoJobResponse;
  if (!json.id) throw new Error("The video provider did not return a job id.");
  return json.id;
}

export async function pollProviderVideo(jobId: string): Promise<{
  status: "queued" | "running" | "succeeded" | "failed";
  url?: string;
  error?: string;
}> {
  const config = await getVideoProviderConfig();
  if (!config.configured) throw new Error(config.setupMessage || nikoSetupMessage("video"));

  const res = await fetch(videoUrl(config.baseUrl, `/videos/generations/${encodeURIComponent(jobId)}`), {
    headers: providerAuthHeaders(config.apiKey),
  });
  if (!res.ok) {
    throw new Error("Could not check the video job status.");
  }
  const json = (await res.json()) as VideoJobResponse;
  const status = String(json.status || "").toLowerCase();
  if (status === "succeeded" || status === "completed" || status === "success") {
    return { status: "succeeded", url: json.url || json.output?.url };
  }
  if (status === "failed" || status === "error") {
    return { status: "failed", error: json.error || "Video generation failed." };
  }
  if (status === "running" || status === "processing") return { status: "running" };
  return { status: "queued" };
}

export async function downloadProviderVideo(url: string): Promise<Buffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error("Could not download the generated video.");
  return Buffer.from(await res.arrayBuffer());
}
