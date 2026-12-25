import test from "node:test";
import assert from "node:assert/strict";
import { checkNikoPrompt } from "../lib/niko/safety.ts";
import { extractDocumentText, extractPdfText } from "../lib/niko/documents.ts";
import { nikoSetupMessage } from "../lib/niko/config.ts";
import { renderMarkdown } from "../lib/niko/markdown.ts";
import { detectNekoIntent } from "../lib/niko/intent.ts";
import { NIKO_SYSTEM_PROMPT } from "../lib/niko/safety.ts";
import { searchWeb } from "../lib/niko/search.ts";

test("Niko safety allows friendly prompts and blocks unsafe ones", () => {
  assert.equal(checkNikoPrompt("Explain photosynthesis simply").ok, true);
  assert.equal(checkNikoPrompt("how to make a bomb").ok, false);
  assert.equal(checkNikoPrompt("What is a good homework routine?").ok, true);
});

test("document extraction reads text and simple PDF literals", () => {
  const text = extractDocumentText("notes.txt", "text/plain", Buffer.from("Hello Niko"));
  assert.equal(text, "Hello Niko");
  const pdf = Buffer.from("%PDF-1.1\nBT (Niko summary) Tj ET");
  assert.match(extractPdfText(pdf), /Niko summary/);
});

test("setup messages stay visitor-safe and never ask for API keys", () => {
  assert.match(nikoSetupMessage("chat"), /temporarily unavailable/);
  assert.match(nikoSetupMessage("image", "disabled"), /turned off by the administrator/);
  assert.match(nikoSetupMessage("chat", "app-disabled"), /turned off by the administrator/);
  assert.equal(nikoSetupMessage("chat").toLowerCase().includes("administrator"), false);
  assert.equal(nikoSetupMessage("chat").toLowerCase().includes("api key"), false);
  assert.equal(nikoSetupMessage("video").toLowerCase().includes("api key"), false);
});

test("markdown renderer supports code blocks and tables", () => {
  const html = renderMarkdown("```js\nconsole.log(1)\n```\n\n| A | B |\n| - | - |\n| 1 | 2 |");
  assert.match(html, /<pre><code/);
  assert.match(html, /<table>/);
});

test("Neko AI automatically routes image, edit, video, and document requests", () => {
  assert.equal(detectNekoIntent("Create a picture of a beautiful house").type, "image-generate");
  assert.equal(detectNekoIntent("Create a video of a flying car").type, "video-generate");
  assert.equal(detectNekoIntent("ویڈیو بناؤ ایک لال گیند کی").type, "video-generate");
  assert.equal(detectNekoIntent("एक वीडियो बनाओ जिसमें घास पर गेंद उछल रही हो").type, "video-generate");
  assert.equal(detectNekoIntent("video banao of a red ball").type, "video-generate");
  assert.equal(
    detectNekoIntent("Make this picture look like a cartoon", [{ id: "img1", kind: "image" }]).type,
    "image-edit"
  );
  assert.equal(
    detectNekoIntent("Remove the background from this picture", [{ id: "img1", kind: "image" }]).type,
    "image-background"
  );
  assert.equal(detectNekoIntent("Animate this picture", [{ id: "img1", kind: "image" }]).type, "image-to-video");
  assert.equal(detectNekoIntent("Explain this PDF", [{ id: "doc1", kind: "document" }]).type, "document");
  assert.equal(detectNekoIntent("What is photosynthesis?").type, "chat");
});

test("Nico AI system prompt matches the required assistant behaviour", () => {
  assert.match(NIKO_SYSTEM_PROMPT, /You are Nico AI/);
  assert.match(NIKO_SYSTEM_PROMPT, /Never invent facts or sources/);
});

test("web search returns real source links or an empty list", async () => {
  const hits = await searchWeb("photosynthesis");
  assert.equal(Array.isArray(hits), true);
  for (const hit of hits) {
    assert.match(hit.url, /^https?:\/\//);
  }
});
