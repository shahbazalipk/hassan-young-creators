"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { MarkdownView } from "@/components/niko/MarkdownView";

type SharedMessage = { role: string; content: string };

export default function SharedNicoChatPage() {
  const params = useParams<{ token: string }>();
  const [title, setTitle] = useState("Shared chat");
  const [messages, setMessages] = useState<SharedMessage[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch(`/api/niko/share-chat/${params.token}`, { cache: "no-store" })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok || data.ok === false) throw new Error(data.error || "This shared chat is unavailable.");
        setTitle(data.chat.title || "Shared chat");
        setMessages(data.chat.messages || []);
      })
      .catch((err) => setError(err.message));
  }, [params.token]);

  return (
    <main className="nico-auth" data-theme="light">
      <div className="nico-panel" style={{ maxWidth: 800, margin: "2rem auto", width: "100%" }}>
      <h1>Nico AI</h1>
      <h2>{title}</h2>
      <p>This is a public read-only copy. The owner can turn sharing off.</p>
      {error ? <p className="nico-error">{error}</p> : null}
      {messages.map((message, index) => (
        <article key={index} className={`nico-bubble ${message.role}`}>
          {message.role === "assistant" ? <MarkdownView text={message.content} /> : <p>{message.content}</p>}
        </article>
      ))}
      </div>
    </main>
  );
}
