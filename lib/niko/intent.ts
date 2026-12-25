export type NekoAssetHint = { id: string; kind: string };

export type NekoIntent =
  | { type: "chat" }
  | { type: "document" }
  | { type: "image-generate"; prompt: string }
  | { type: "image-edit"; prompt: string; assetId: string }
  | { type: "image-background"; assetId: string }
  | { type: "video-generate"; prompt: string }
  | { type: "image-to-video"; prompt: string; assetId: string };

const IMAGE_WORD =
  "(?:picture|image|photo|illustration|drawing|artwork|poster|tasveer|tasvir|تصویر|तस्वीर|صورة)";
const VIDEO_WORD = "(?:video|clip|movie|animation|film|ویڈیو|فلم|वीडियो|फ़िल्म|फिल्म|فيديو|فلم)";
const CREATE_WORD =
  "(?:create|generate|make|render|produce|draw|paint|design|banao|bana\\s*do|banado|banaen|banaye|banaao|بناؤ|بنائیں|बनाओ|बनाएं|crée|crear|mach|erstelle)";

function hasVideoWord(text: string) {
  return new RegExp(VIDEO_WORD, "i").test(text);
}

function hasCreateCue(text: string) {
  return new RegExp(`(?:${CREATE_WORD}|\\bof\\b|کی|का|की)`, "i").test(text);
}

function isDescribeRequest(text: string) {
  return /\b(what|who|where|when|why|how|describe|explain|caption|look at|tell me about|summarize|analyse|analyze)\b/i.test(
    text
  ) || /کیا|کون|بتاؤ|دیکھ|क्या|कौन|बताओ|देख/.test(text);
}

export function detectNekoIntent(message: string, assets: NekoAssetHint[] = []): NekoIntent {
  const text = String(message || "").trim();
  const images = assets.filter((asset) => asset.kind === "image");
  const documents = assets.filter((asset) => asset.kind === "document");
  const firstImage = images[0];

  if (
    firstImage &&
    (/\b(remove|cut(?:\s+out)?|erase|delete)\b[\s\S]{0,40}\bbackground\b/i.test(text) ||
      /background\s*(hatao|hata\s*do|remove)/i.test(text) ||
      /پس منظر|बैकग्राउंड/.test(text))
  ) {
    return { type: "image-background", assetId: firstImage.id };
  }

  if (
    firstImage &&
    (/\banimate\b/i.test(text) ||
      /\b(bring|make)\b[\s\S]{0,30}\b(alive|move|moving|life)\b/i.test(text) ||
      /\bimage[\s-]?to[\s-]?video\b/i.test(text) ||
      (hasVideoWord(text) && hasCreateCue(text)))
  ) {
    return {
      type: "image-to-video",
      prompt: text || "Bring this picture to life with gentle natural motion",
      assetId: firstImage.id,
    };
  }

  if (hasVideoWord(text) && (hasCreateCue(text) || new RegExp(`${VIDEO_WORD}\\s+(of|کی|का|की)`, "i").test(text))) {
    return { type: "video-generate", prompt: text };
  }

  if (firstImage && text && isDescribeRequest(text) && !new RegExp(CREATE_WORD, "i").test(text)) {
    return { type: "chat" };
  }

  if (firstImage) {
    return {
      type: "image-edit",
      prompt: text || "Improve this picture while keeping the same subject and composition",
      assetId: firstImage.id,
    };
  }

  if (
    new RegExp(`${CREATE_WORD}[\\s\\S]{0,50}${IMAGE_WORD}`, "i").test(text) ||
    new RegExp(`${IMAGE_WORD}\\s+(of|کی|का|की)`, "i").test(text)
  ) {
    return { type: "image-generate", prompt: text };
  }

  if (documents.length && (!text || isDescribeRequest(text))) {
    return { type: "document" };
  }

  return { type: "chat" };
}

export function mediaKindForIntent(intent: NekoIntent): "image" | "video" | null {
  if (intent.type === "image-generate" || intent.type === "image-edit" || intent.type === "image-background") {
    return "image";
  }
  if (intent.type === "video-generate" || intent.type === "image-to-video") {
    return "video";
  }
  return null;
}
