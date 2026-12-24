"use client";

import { renderMarkdown } from "@/lib/niko/markdown";

export function MarkdownView({ text }: { text: string }) {
  return (
    <div
      className="niko-markdown"
      dangerouslySetInnerHTML={{ __html: renderMarkdown(text) }}
    />
  );
}
