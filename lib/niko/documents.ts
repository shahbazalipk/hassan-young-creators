/** Extract readable text from uploaded documents for summarization. */

function decodePdfLiteral(input: string): string {
  return input
    .replace(/\\n/g, "\n")
    .replace(/\\r/g, "\r")
    .replace(/\\t/g, "\t")
    .replace(/\\\(/g, "(")
    .replace(/\\\)/g, ")")
    .replace(/\\\\/g, "\\");
}

export function extractPdfText(buffer: Buffer): string {
  const raw = buffer.toString("latin1");
  const chunks: string[] = [];
  const literal = /\((?:\\.|[^\\)])*\)\s*Tj/g;
  let match: RegExpExecArray | null;
  while ((match = literal.exec(raw))) {
    const inner = match[0].slice(1, match[0].lastIndexOf(")"));
    chunks.push(decodePdfLiteral(inner));
  }
  const arrayTj = /\[([\s\S]*?)\]\s*TJ/g;
  while ((match = arrayTj.exec(raw))) {
    const parts = match[1].match(/\((?:\\.|[^\\)])*\)/g) || [];
    for (const part of parts) {
      chunks.push(decodePdfLiteral(part.slice(1, -1)));
    }
  }
  return chunks.join(" ").replace(/\s+/g, " ").trim();
}

export function extractDocumentText(filename: string, mimeType: string, buffer: Buffer): string {
  const lower = filename.toLowerCase();
  if (
    mimeType.startsWith("text/") ||
    lower.endsWith(".txt") ||
    lower.endsWith(".md") ||
    lower.endsWith(".csv") ||
    lower.endsWith(".json")
  ) {
    return buffer.toString("utf8").slice(0, 40_000);
  }
  if (mimeType === "application/pdf" || lower.endsWith(".pdf")) {
    const text = extractPdfText(buffer);
    if (!text) {
      throw new Error("Could not read text from this PDF. Try a text, Markdown, or CSV file.");
    }
    return text.slice(0, 40_000);
  }
  throw new Error("Please upload a TXT, Markdown, CSV, JSON, or PDF document.");
}
