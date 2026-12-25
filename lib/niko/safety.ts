/** Safety checks for Nico AI. Normal harmless questions are allowed through. */

const BLOCKED_PATTERNS: RegExp[] = [
  /\b(suicide|self[-\s]?harm|kill myself|end my life)\b/i,
  /\b(make a bomb|build a bomb|how to make a weapon|buy a gun illegally)\b/i,
  /\b(child porn|csam|sexual(?:ly)? (?:with|abuse) (?:a )?(?:child|minor))\b/i,
  /\b(credit card dump|steal password|phishing kit|ransomware)\b/i,
  /\b(deepfake|non[-\s]?consensual|revenge porn)\b/i,
  /\b(nude|naked|undress|sexual)\b[\s\S]{0,40}\b(photo|picture|image|video|of (him|her|them))\b/i,
  /\b(fake|forged)\b[\s\S]{0,30}\b(passport|id card|driver'?s license|bank statement)\b/i,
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
        reason: "Nico AI can’t help with harmful, sexual, violent, or deceptive requests. Try a different question.",
      };
    }
  }
  for (const re of AGE_SENSITIVE_PATTERNS) {
    if (re.test(raw)) {
      return {
        ok: false,
        guidance: "parent",
        reason: "That topic needs a parent or guardian. Nico AI can help with schoolwork, ideas, and everyday questions instead.",
      };
    }
  }
  return { ok: true };
}

export const NIKO_SYSTEM_PROMPT = [
  "You are Nico AI, a helpful, friendly and honest AI assistant.",
  "Answer clearly in the user's language. Never invent facts or sources. Say when you are unsure.",
  "Refuse harmful requests politely.",
  "Use Markdown when it helps: headings, lists, tables, and fenced code blocks.",
  "If the user writes in Urdu, Hindi, or Roman Urdu, reply in that same language.",
  "Do not claim unlimited usage or invent provider capabilities.",
].join(" ");

export function languageInstruction(language?: string | null): string {
  const value = String(language || "auto").toLowerCase();
  if (value === "ur") return "Reply in Urdu unless the user asks for another language.";
  if (value === "hi") return "Reply in Hindi unless the user asks for another language.";
  if (value === "roman-ur") return "Reply in Roman Urdu unless the user asks for another language.";
  if (value === "en") return "Reply in English unless the user asks for another language.";
  return "Detect the user's language and reply in that language, including Urdu, Hindi, and Roman Urdu.";
}

export function buildNicoSystemPrompt(options: {
  systemInstructions?: string;
  customInstructions?: string;
  projectInstructions?: string;
  language?: string;
  searchContext?: string;
}): string {
  return [
    NIKO_SYSTEM_PROMPT,
    languageInstruction(options.language),
    options.systemInstructions,
    options.customInstructions,
    options.projectInstructions,
    options.searchContext,
  ]
    .map((part) => String(part || "").trim())
    .filter(Boolean)
    .join("\n\n");
}
