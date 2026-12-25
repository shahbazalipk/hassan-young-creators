"use client";

import { useEffect, useRef } from "react";
import { renderMarkdown } from "@/lib/niko/markdown";

export function MarkdownView({ text }: { text: string }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    root.querySelectorAll("pre").forEach((pre) => {
      if (pre.querySelector(".nico-copy-code")) return;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "nico-copy-code";
      button.textContent = "Copy";
      button.addEventListener("click", () => {
        const code = pre.querySelector("code")?.textContent || pre.textContent || "";
        void navigator.clipboard.writeText(code);
        button.textContent = "Copied";
        window.setTimeout(() => {
          button.textContent = "Copy";
        }, 1200);
      });
      pre.appendChild(button);
    });
  }, [text]);

  return (
    <div
      ref={ref}
      className="niko-markdown nico-markdown neko-markdown"
      dangerouslySetInnerHTML={{ __html: renderMarkdown(text) }}
    />
  );
}
