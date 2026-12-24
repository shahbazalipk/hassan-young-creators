/** Child-safe prompt checks for Niko AI on Hassan's young-creator site. */

const BLOCKED_PATTERNS: RegExp[] = [
  /\b(kill|murder|suicide|self[-\s]?harm|weapon|gun|bomb|terror|drugs?|alcohol|beer|wine|vodka|cigarette|vape|porn|sex|nude|naked|racist|slur)\b/i,
  /\b(gore|torture|molest|kidnap|bloodshed)\b/i,
  /\b(dating|girlfriend|boyfriend)\b/i,
];

export type NikoSafetyResult = { ok: true } | { ok: false; reason: string };

export function checkNikoPrompt(text: string, maxLength = 4000): NikoSafetyResult {
  const raw = String(text || "").trim();
  if (!raw) return { ok: false, reason: "Please enter a message or prompt." };
  if (raw.length > maxLength) {
    return { ok: false, reason: `Please keep this under ${maxLength} characters.` };
  }
  for (const re of BLOCKED_PATTERNS) {
    if (re.test(raw)) {
      return {
        ok: false,
        reason: "Niko AI is a kid-friendly workspace. Please try a safer prompt.",
      };
    }
  }
  return { ok: true };
}

export const NIKO_SYSTEM_PROMPT = [
  "You are Niko, a friendly creative helper on Hassan's young creator website.",
  "Be warm, clear, and encouraging. Help with homework-style explanations, stories, coding, art ideas, and creative projects.",
  "Keep every reply child-safe. Do not provide adult, violent, hateful, or dangerous instructions.",
  "If a request is unsafe, refuse kindly and suggest a safer creative alternative.",
  "Use Markdown when it helps: headings, lists, tables, and fenced code blocks.",
].join(" ");
