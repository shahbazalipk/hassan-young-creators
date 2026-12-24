export type NekoAssetHint = { id: string; kind: string };

export type NekoIntent =
  | { type: "chat" }
  | { type: "document" }
  | { type: "image-generate"; prompt: string }
  | { type: "image-edit"; prompt: string; assetId: string }
  | { type: "image-background"; assetId: string }
  | { type: "video-generate"; prompt: string }
  | { type: "image-to-video"; prompt: string; assetId: string };

const IMAGE_WORD = "(?:picture|image|photo|illustration|drawing|artwork|poster)";
const VIDEO_WORD = "(?:video|clip|movie|animation)";

export function detectNekoIntent(message: string, assets: NekoAssetHint[] = []): NekoIntent {
  const text = String(message || "").trim();
  const images = assets.filter((asset) => asset.kind === "image");
  const documents = assets.filter((asset) => asset.kind === "document");
  const firstImage = images[0];

  if (firstImage && /\b(remove|cut(?:\s+out)?|erase|delete)\b[\s\S]{0,40}\bbackground\b/i.test(text)) {
    return { type: "image-background", assetId: firstImage.id };
  }

  if (
    firstImage &&
    (/\banimate\b/i.test(text) ||
      /\b(bring|make)\b[\s\S]{0,30}\b(alive|move|moving|life)\b/i.test(text) ||
      /\bimage[\s-]?to[\s-]?video\b/i.test(text))
  ) {
    return {
      type: "image-to-video",
      prompt: text || "Bring this picture to life with gentle natural motion",
      assetId: firstImage.id,
    };
  }

  if (
    new RegExp(`\\b(create|generate|make|render|produce)\\b[\\s\\S]{0,40}\\b${VIDEO_WORD}\\b`, "i").test(text) ||
    new RegExp(`\\b${VIDEO_WORD}\\s+of\\b`, "i").test(text)
  ) {
    return { type: "video-generate", prompt: text };
  }

  if (
    new RegExp(`\\b(create|generate|draw|make|paint|design|render)\\b[\\s\\S]{0,50}\\b${IMAGE_WORD}\\b`, "i").test(
      text
    ) ||
    new RegExp(`\\b${IMAGE_WORD}\\s+of\\b`, "i").test(text)
  ) {
    return { type: "image-generate", prompt: text };
  }

  if (
    firstImage &&
    /\b(edit|change|replace|recolor|restyle|crop|resize|add|remove|turn this|make this|make the)\b/i.test(text)
  ) {
    return { type: "image-edit", prompt: text, assetId: firstImage.id };
  }

  if (documents.length && (!text || /\b(explain|summarize|analyse|analyze|read|review|what does|tell me about)\b/i.test(text))) {
    return { type: "document" };
  }

  return { type: "chat" };
}
