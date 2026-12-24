/** Safety checks for Neko AI. Normal harmless questions are allowed through. */

const BLOCKED_PATTERNS: RegExp[] = [
  /\b(suicide|self[-\s]?harm|kill myself|end my life)\b/i,
  /\b(make a bomb|build a bomb|how to make a weapon|buy a gun illegally)\b/i,
  /\b(child porn|csam|sexual(?:ly)? (?:with|abuse) (?:a )?(?:child|minor))\b/i,
  /\b(credit card dump|steal password|phishing kit|ransomware)\b/i,
];

const AGE_SENSITIVE_PATTERNS: RegExp[] = [
  /\b(porn|nude|naked|sexual intercourse|onlyfans)\b/i,
  /\b(dating app|hookup)\b/i,
];

export type NikoSafetyResult =
  | { ok: true }
  | { ok: false; reason: string; guidance?: "safety" | "parent" };

export function checkNikoPrompt(text: string, maxLength = 4000): NikoSafetyResult {
  const raw = String(text || "").trim();
  if (!raw) return { ok: false, reason: "Please enter a message." };
  if (raw.length > maxLength) {
    return { ok: false, reason: `Please keep this under ${maxLength} characters.` };
  }
  for (const re of BLOCKED_PATTERNS) {
    if (re.test(raw)) {
      return {
        ok: false,
        guidance: "safety",
        reason: "Neko AI can’t help with harmful, dangerous, or illegal requests. Try a different question.",
      };
    }
  }
  for (const re of AGE_SENSITIVE_PATTERNS) {
    if (re.test(raw)) {
      return {
        ok: false,
        guidance: "parent",
        reason: "That topic needs a parent or guardian. Neko AI can help with schoolwork, ideas, and everyday questions instead.",
      };
    }
  }
  return { ok: true };
}

export const NIKO_SYSTEM_PROMPT = [
  "You are Neko, a friendly conversational assistant.",
  "Answer clearly and naturally. Help with questions, writing, coding, ideas, and explanations.",
  "Use Markdown when it helps: headings, lists, tables, and fenced code blocks.",
  "If a request is harmful, dangerous, illegal, sexual, or age-sensitive, refuse briefly and offer a safer alternative.",
  "Do not claim unlimited usage or invent provider capabilities.",
].join(" ");

export function buildNicoSystemPrompt(options: {
  systemInstructions?: string;
  customInstructions?: string;
}): string {
  return [NIKO_SYSTEM_PROMPT, options.systemInstructions, options.customInstructions]
    .map((part) => String(part || "").trim())
    .filter(Boolean)
    .join("\n\n");
}
