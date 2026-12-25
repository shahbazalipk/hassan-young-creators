/** Server-only Nico AI configuration. Never import this into client components. */

import { decryptSecret } from "@/lib/niko/secrets";
import { getNikoSettings } from "@/lib/niko/workspace";

function firstNonEmpty(...values: Array<string | undefined | null>): string {
  for (const value of values) {
    const trimmed = String(value || "").trim();
    if (trimmed) return trimmed;
  }
  return "";
}

export type NikoProviderKind = "chat" | "image" | "video";
export type NikoProviderSource = "admin" | "env" | "free" | "none";

export type NikoProviderConfig = {
  kind: NikoProviderKind;
  adapter: string;
  configured: boolean;
  enabled: boolean;
  source: NikoProviderSource;
  baseUrl: string;
  model: string;
  apiKey: string;
  setupMessage: string;
};

function envChatKey() {
  return firstNonEmpty(process.env.NIKO_CHAT_API_KEY, process.env.OPENAI_API_KEY, process.env.QUIZ_AI_API_KEY);
}

function envImageKey() {
  return firstNonEmpty(
    process.env.NIKO_IMAGE_API_KEY,
    process.env.NIKO_CHAT_API_KEY,
    process.env.OPENAI_API_KEY
  );
}

function envVideoKey() {
  return firstNonEmpty(process.env.NIKO_VIDEO_API_KEY, process.env.POLLINATIONS_API_KEY);
}

export async function getHuggingfaceToken(): Promise<string> {
  const settings = await getNikoSettings();
  const adminVideoKey = settings.videoBaseUrl ? "" : decryptSecret(settings.videoApiKeyEnc);
  return firstNonEmpty(
    process.env.HF_TOKEN,
    process.env.HUGGINGFACE_API_KEY,
    adminVideoKey,
    settings.videoBaseUrl ? "" : process.env.NIKO_VIDEO_API_KEY
  );
}

export function nikoSetupMessage(
  kind: NikoProviderKind,
  reason: "disabled" | "unavailable" | "app-disabled" = "unavailable"
): string {
  if (reason === "app-disabled") {
    return "Nico AI is turned off by the administrator.";
  }
  if (reason === "disabled") {
    if (kind === "chat") return "Chat is turned off by the administrator.";
    if (kind === "image") return "Image tools are turned off by the administrator.";
    return "Video tools are turned off by the administrator.";
  }
  if (kind === "chat") {
    return "Nico AI chat is temporarily unavailable. Please try again in a moment.";
  }
  if (kind === "image") {
    return "Image generation is temporarily unavailable. Please try again in a moment.";
  }
  return "Video generation is temporarily unavailable. Please try again in a moment.";
}

function disabledProvider(kind: NikoProviderKind, appDisabled: boolean): NikoProviderConfig {
  return {
    kind,
    adapter: "disabled",
    configured: false,
    enabled: false,
    source: "none",
    baseUrl: "",
    model: "",
    apiKey: "",
    setupMessage: nikoSetupMessage(kind, appDisabled ? "app-disabled" : "disabled"),
  };
}

export async function getChatProviderConfig(modelOverride?: string): Promise<NikoProviderConfig> {
  const settings = await getNikoSettings();
  if (settings.nicoEnabled === false) {
    return disabledProvider("chat", true);
  }
  if (settings.chatEnabled === false) {
    return disabledProvider("chat", false);
  }

  const adminKey = decryptSecret(settings.chatApiKeyEnc);
  const envKey = envChatKey();
  const apiKey = firstNonEmpty(adminKey, envKey);
  if (apiKey) {
    return {
      kind: "chat",
      adapter: "openai-compatible",
      configured: true,
      enabled: true,
      source: adminKey ? "admin" : "env",
      baseUrl: firstNonEmpty(
        settings.chatBaseUrl,
        process.env.NIKO_CHAT_BASE_URL,
        process.env.QUIZ_AI_BASE_URL,
        "https://api.openai.com/v1"
      ).replace(/\/$/, ""),
      model: firstNonEmpty(modelOverride, settings.chatModel, process.env.NIKO_CHAT_MODEL, process.env.QUIZ_AI_MODEL, "gpt-4o-mini"),
      apiKey,
      setupMessage: "",
    };
  }

  return {
    kind: "chat",
    adapter: "pollinations-chat",
    configured: true,
    enabled: true,
    source: "free",
    baseUrl: "https://text.pollinations.ai",
    model: "openai",
    apiKey: "",
    setupMessage: "",
  };
}

export async function getImageProviderConfig(modelOverride?: string): Promise<NikoProviderConfig> {
  const settings = await getNikoSettings();
  if (settings.nicoEnabled === false) {
    return disabledProvider("image", true);
  }
  if (settings.imageEnabled === false) {
    return disabledProvider("image", false);
  }

  const adminKey = decryptSecret(settings.imageApiKeyEnc);
  const envKey = envImageKey();
  const apiKey = firstNonEmpty(adminKey, envKey);
  if (apiKey) {
    return {
      kind: "image",
      adapter: "openai-compatible",
      configured: true,
      enabled: true,
      source: adminKey ? "admin" : "env",
      baseUrl: firstNonEmpty(
        settings.imageBaseUrl,
        process.env.NIKO_IMAGE_BASE_URL,
        process.env.NIKO_CHAT_BASE_URL,
        "https://api.openai.com/v1"
      ).replace(/\/$/, ""),
      model: firstNonEmpty(modelOverride, settings.imageModel, process.env.NIKO_IMAGE_MODEL, "dall-e-3"),
      apiKey,
      setupMessage: "",
    };
  }

  return {
    kind: "image",
    adapter: "pollinations-image",
    configured: true,
    enabled: true,
    source: "free",
    baseUrl: "https://image.pollinations.ai",
    model: firstNonEmpty(modelOverride, settings.imageModel, "sana"),
    apiKey: "",
    setupMessage: "",
  };
}

export async function getVideoProviderConfig(modelOverride?: string): Promise<NikoProviderConfig> {
  const settings = await getNikoSettings();
  if (settings.nicoEnabled === false) {
    return disabledProvider("video", true);
  }
  if (settings.videoEnabled === false) {
    return disabledProvider("video", false);
  }

  const adminKey = decryptSecret(settings.videoApiKeyEnc);
  const envKey = envVideoKey();
  const apiKey = firstNonEmpty(adminKey, envKey);
  const baseUrl = firstNonEmpty(settings.videoBaseUrl, process.env.NIKO_VIDEO_BASE_URL);
  if (apiKey && baseUrl) {
    return {
      kind: "video",
      adapter: "generic-http",
      configured: true,
      enabled: true,
      source: adminKey ? "admin" : "env",
      baseUrl: baseUrl.replace(/\/$/, ""),
      model: firstNonEmpty(modelOverride, settings.videoModel, process.env.NIKO_VIDEO_MODEL, "video-default"),
      apiKey,
      setupMessage: "",
    };
  }
  if (firstNonEmpty(process.env.POLLINATIONS_API_KEY) && !adminKey) {
    return {
      kind: "video",
      adapter: "pollinations-video",
      configured: true,
      enabled: true,
      source: "env",
      baseUrl: "https://gen.pollinations.ai",
      model: firstNonEmpty(modelOverride, settings.videoModel, process.env.NIKO_VIDEO_MODEL, "google/veo-3.1-fast"),
      apiKey: process.env.POLLINATIONS_API_KEY || "",
      setupMessage: "",
    };
  }

  const hfToken = firstNonEmpty(process.env.HF_TOKEN, process.env.HUGGINGFACE_API_KEY, adminKey, process.env.NIKO_VIDEO_API_KEY);
  return {
    kind: "video",
    adapter: "huggingface-ltx",
    configured: true,
    enabled: true,
    source: hfToken ? (adminKey ? "admin" : "env") : "free",
    baseUrl: "https://lightricks-ltx-video-distilled.hf.space",
    model: firstNonEmpty(modelOverride, settings.videoModel, "ltx-video-distilled"),
    apiKey: hfToken,
    setupMessage: "",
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

function publicProvider(config: NikoProviderConfig) {
  return {
    configured: config.configured,
    enabled: config.enabled,
    disabledByAdmin: config.enabled === false,
    adapter: config.adapter,
    model: config.model,
    source: config.source,
    setupMessage: config.setupMessage,
  };
}

export async function publicProviderStatus() {
  const settings = await getNikoSettings();
  const [chat, image, video] = await Promise.all([
    getChatProviderConfig(),
    getImageProviderConfig(),
    getVideoProviderConfig(),
  ]);
  const s3 = getS3Config();
  return {
    nicoEnabled: settings.nicoEnabled !== false,
    online: true,
    chat: publicProvider(chat),
    image: publicProvider(image),
    video: publicProvider(video),
    storage: {
      mode: s3.configured ? "s3-compatible" : "local-secure",
      s3Configured: s3.configured,
    },
  };
}

export function providerAuthHeaders(apiKey: string): Record<string, string> {
  return apiKey ? { Authorization: `Bearer ${apiKey}` } : {};
}

export function friendlyProviderError(status: number, detail: string, kind: NikoProviderKind): string {
  if (status === 402 || status === 429 || /rate limit|quota|FREE_LIMIT|insufficient_quota/i.test(detail)) {
    return "The AI service is busy or reached a free usage limit. Please wait a minute and try again.";
  }
  if (status === 413 || /payload too large|too large|16000|16,000/i.test(detail)) {
    return "That photo is too large to send to the chat model. Please try a smaller picture.";
  }
  if (kind === "chat" && /model/i.test(detail)) {
    return "The selected chat model is not available from the provider.";
  }
  if (kind === "chat") return "The chat provider could not start a reply. Please retry.";
  if (kind === "image") return "The image provider could not finish that picture. Please retry.";
  return "The video provider could not finish that clip. Please retry.";
}
