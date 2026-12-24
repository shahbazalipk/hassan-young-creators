import { getVideoProviderConfig, nikoSetupMessage } from "@/lib/niko/config";

type VideoJobResponse = {
  id?: string;
  status?: string;
  url?: string;
  output?: { url?: string };
  error?: string;
};

function videoUrl(base: string, path: string): string {
  return `${base.replace(/\/$/, "")}${path}`;
}

export async function startProviderVideo(prompt: string, model?: string): Promise<string> {
  const config = getVideoProviderConfig(model);
  if (!config.configured) throw new Error(nikoSetupMessage("video"));

  const res = await fetch(videoUrl(config.baseUrl, "/videos/generations"), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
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
  const config = getVideoProviderConfig();
  if (!config.configured) throw new Error(nikoSetupMessage("video"));

  const res = await fetch(videoUrl(config.baseUrl, `/videos/generations/${encodeURIComponent(jobId)}`), {
    headers: { Authorization: `Bearer ${config.apiKey}` },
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
