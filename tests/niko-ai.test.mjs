import test from "node:test";
import assert from "node:assert/strict";
import { checkNikoPrompt } from "../lib/niko/safety.ts";
import { extractDocumentText, extractPdfText } from "../lib/niko/documents.ts";
import { publicProviderStatus, nikoSetupMessage } from "../lib/niko/config.ts";
import { renderMarkdown } from "../lib/niko/markdown.ts";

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

test("provider status never includes API keys and setup messages stay clear", () => {
  const status = publicProviderStatus();
  const serialized = JSON.stringify(status);
  assert.equal(serialized.includes("API_KEY"), false);
  assert.equal(serialized.includes("sk-"), false);
  assert.match(nikoSetupMessage("chat"), /not connected yet/);
});

test("markdown renderer supports code blocks and tables", () => {
  const html = renderMarkdown("```js\nconsole.log(1)\n```\n\n| A | B |\n| - | - |\n| 1 | 2 |");
  assert.match(html, /<pre><code/);
  assert.match(html, /<table>/);
});
