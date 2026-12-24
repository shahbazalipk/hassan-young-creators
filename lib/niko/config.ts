/** Server-only Niko AI configuration. Never import this into client components. */

function firstNonEmpty(...values: Array<string | undefined>): string {
  for (const value of values) {
    const trimmed = String(value || "").trim();
    if (trimmed) return trimmed;
  }
  return "";
}

export type NikoProviderKind = "chat" | "image" | "video";

export type NikoProviderConfig = {
  kind: NikoProviderKind;
  adapter: string;
  configured: boolean;
  baseUrl: string;
  model: string;
  apiKey: string;
};

export function getChatProviderConfig(modelOverride?: string): NikoProviderConfig {
  const apiKey = firstNonEmpty(
    process.env.NIKO_CHAT_API_KEY,
    process.env.OPENAI_API_KEY,
    process.env.QUIZ_AI_API_KEY
  );
  const baseUrl = firstNonEmpty(
    process.env.NIKO_CHAT_BASE_URL,
    process.env.QUIZ_AI_BASE_URL,
    "https://api.openai.com/v1"
  ).replace(/\/$/, "");
  const model = firstNonEmpty(
    modelOverride,
    process.env.NIKO_CHAT_MODEL,
    process.env.QUIZ_AI_MODEL,
    "gpt-4o-mini"
  );
  return {
    kind: "chat",
    adapter: "openai-compatible",
    configured: Boolean(apiKey),
    baseUrl,
    model,
    apiKey,
  };
}

export function getImageProviderConfig(modelOverride?: string): NikoProviderConfig {
  const apiKey = firstNonEmpty(
    process.env.NIKO_IMAGE_API_KEY,
    process.env.NIKO_CHAT_API_KEY,
    process.env.OPENAI_API_KEY
  );
  const baseUrl = firstNonEmpty(
    process.env.NIKO_IMAGE_BASE_URL,
    process.env.NIKO_CHAT_BASE_URL,
    "https://api.openai.com/v1"
  ).replace(/\/$/, "");
  const model = firstNonEmpty(modelOverride, process.env.NIKO_IMAGE_MODEL, "dall-e-3");
  return {
    kind: "image",
    adapter: "openai-compatible",
    configured: Boolean(apiKey),
    baseUrl,
    model,
    apiKey,
  };
}

export function getVideoProviderConfig(modelOverride?: string): NikoProviderConfig {
  const apiKey = firstNonEmpty(process.env.NIKO_VIDEO_API_KEY);
  const baseUrl = firstNonEmpty(process.env.NIKO_VIDEO_BASE_URL).replace(/\/$/, "");
  const model = firstNonEmpty(modelOverride, process.env.NIKO_VIDEO_MODEL, "video-default");
  return {
    kind: "video",
    adapter: "generic-http",
    configured: Boolean(apiKey && baseUrl),
    baseUrl,
    model,
    apiKey,
  };
}

export function getS3Config() {
  const bucket = firstNonEmpty(process.env.S3_BUCKET);
  const accessKey = firstNonEmpty(process.env.S3_ACCESS_KEY_ID);
  const secretKey = firstNonEmpty(process.env.S3_SECRET_ACCESS_KEY);
  const endpoint = firstNonEmpty(process.env.S3_ENDPOINT);
  const region = firstNonEmpty(process.env.S3_REGION, "us-east-1");
  return {
    configured: Boolean(bucket && accessKey && secretKey),
    bucket,
    accessKey,
    secretKey,
    endpoint,
    region,
    publicBaseUrl: firstNonEmpty(process.env.S3_PUBLIC_BASE_URL),
  };
}

export function nikoSetupMessage(kind: NikoProviderKind): string {
  if (kind === "chat") {
    return "Niko AI chat is not connected yet. Ask a parent or admin to add a chat API key on the server, then try again.";
  }
  if (kind === "image") {
    return "Image generation is not connected yet. Ask a parent or admin to add an image API key on the server, then try again.";
  }
  return "Video generation is not connected yet. Ask a parent or admin to add a video API key and provider URL on the server. Video editing with uploaded clips still works.";
}

export function publicProviderStatus() {
  const chat = getChatProviderConfig();
  const image = getImageProviderConfig();
  const video = getVideoProviderConfig();
  const s3 = getS3Config();
  return {
    chat: {
      configured: chat.configured,
      adapter: chat.adapter,
      model: chat.model,
      setupMessage: chat.configured ? "" : nikoSetupMessage("chat"),
    },
    image: {
      configured: image.configured,
      adapter: image.adapter,
      model: image.model,
      setupMessage: image.configured ? "" : nikoSetupMessage("image"),
    },
    video: {
      configured: video.configured,
      adapter: video.adapter,
      model: video.model,
      setupMessage: video.configured ? "" : nikoSetupMessage("video"),
    },
    storage: {
      mode: s3.configured ? "s3-compatible" : "local-secure",
      s3Configured: s3.configured,
    },
  };
}
