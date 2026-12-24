"use client";

import { renderMarkdown } from "@/lib/niko/markdown";

export function MarkdownView({ text }: { text: string }) {
  return (
    <div
      className="niko-markdown nico-markdown neko-markdown"
      dangerouslySetInnerHTML={{ __html: renderMarkdown(text) }}
    />
  );
}
