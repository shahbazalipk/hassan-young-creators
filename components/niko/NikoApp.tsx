"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { MarkdownView } from "@/components/niko/MarkdownView";

type ChatItem = {
  id: string;
  title: string;
  pinned?: boolean;
  archived?: boolean;
  updatedAt?: string;
};
type Message = { id?: string; role: string; content: string; attachments?: string[] };
type Asset = {
  id: string;
  kind: string;
  filename: string;
  mimeType: string;
  url: string;
  downloadUrl: string;
};
type Features = { voiceEnabled: boolean; uploadsEnabled: boolean; ttsEnabled: boolean };
type View = "chat" | "image" | "video" | "library" | "settings";
type ProviderInfo = { configured?: boolean; enabled?: boolean; disabledByAdmin?: boolean; setupMessage?: string };

const SUGGESTIONS = [
  "Explain this simply",
  "Create an image prompt",
  "Summarize this document",
  "Help me build a website",
  "Generate ideas",
];

async function readJson(res: Response) {
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) {
    throw new Error(data.error || "Something went wrong. Please retry.");
  }
  return data;
}

export function NikoApp() {
  const [csrf, setCsrf] = useState("");
  const [view, setView] = useState<View>("chat");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [chats, setChats] = useState<ChatItem[]>([]);
  const [archivedChats, setArchivedChats] = useState<ChatItem[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [query, setQuery] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [chatId, setChatId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [pendingAssets, setPendingAssets] = useState<Asset[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [setupMessage, setSetupMessage] = useState("");
  const [providers, setProviders] = useState<Record<string, ProviderInfo>>({});
  const [imagePrompt, setImagePrompt] = useState("");
  const [editPrompt, setEditPrompt] = useState("");
  const [videoPrompt, setVideoPrompt] = useState("");
  const [selectedAssetId, setSelectedAssetId] = useState("");
  const [previewAsset, setPreviewAsset] = useState<Asset | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [features, setFeatures] = useState<Features>({
    voiceEnabled: true,
    uploadsEnabled: true,
    ttsEnabled: true,
  });
  const [customInstructions, setCustomInstructions] = useState("");
  const [preferredModel, setPreferredModel] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const headers = useMemo(
    () => ({ "Content-Type": "application/json", "x-csrf-token": csrf }),
    [csrf]
  );

  async function bootstrap(statusOnly = false) {
    let lastError: Error | null = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const data = await readJson(await fetch("/api/niko/bootstrap", { cache: "no-store" }));
        setCsrf(data.csrfToken);
        setIsAdmin(data.isAdmin === true);
        setProviders(data.providers || {});
        const chat = data.providers?.chat;
        const appOff = data.nicoEnabled === false || data.providers?.nicoEnabled === false;
        if (appOff || chat?.disabledByAdmin) {
          setSetupMessage(chat?.setupMessage || "Nico AI is turned off by the administrator.");
        } else {
          setSetupMessage("");
        }
        setFeatures(data.features || { voiceEnabled: true, uploadsEnabled: true, ttsEnabled: true });
        if (!statusOnly) {
          setChats(data.chats || []);
          setAssets(data.assets || []);
          setCustomInstructions(data.preferences?.customInstructions || "");
          setPreferredModel(data.preferences?.preferredModel || data.settings?.chatModel || "");
        }
        setError("");
        return;
      } catch (err) {
        lastError = err instanceof Error ? err : new Error("Nico AI could not connect. Retrying…");
        await new Promise((resolve) => setTimeout(resolve, 800 * (attempt + 1)));
      }
    }
    throw lastError || new Error("Nico AI could not connect. Please retry.");
  }

  useEffect(() => {
    bootstrap().catch((err) => setError(err.message || "Nico AI could not connect. Please retry."));
    const recheck = () => {
      bootstrap(true).catch(() => {
        setError("Nico AI could not connect. Please retry.");
      });
    };
    window.addEventListener("focus", recheck);
    const timer = window.setInterval(recheck, 8000);
    return () => {
      window.removeEventListener("focus", recheck);
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, busy]);

  async function refreshChats(nextQuery = query, archived = showArchived) {
    const data = await readJson(
      await fetch(`/api/niko/chats?q=${encodeURIComponent(nextQuery)}&archived=${archived ? "1" : "0"}`, {
        cache: "no-store",
      })
    );
    if (archived) setArchivedChats(data.chats || []);
    else setChats(data.chats || []);
  }

  async function openChat(id: string) {
    setError("");
    const data = await readJson(await fetch(`/api/niko/chats/${id}`, { cache: "no-store" }));
    setChatId(id);
    setMessages(data.chat.messages || []);
    setView("chat");
    setSidebarOpen(false);
  }

  function newChat() {
    abortRef.current?.abort();
    setChatId(null);
    setMessages([]);
    setPendingAssets([]);
    setDraft("");
    setEditingId(null);
    setView("chat");
    setSidebarOpen(false);
  }

  async function uploadFile(file: File) {
    setBusy(true);
    setError("");
    try {
      const form = new FormData();
      form.set("file", file);
      const res = await fetch("/api/niko/upload", {
        method: "POST",
        headers: { "x-csrf-token": csrf },
        body: form,
      });
      const data = await readJson(res);
      setPendingAssets((current) => [...current, data.asset]);
      const assetData = await readJson(await fetch("/api/niko/assets", { cache: "no-store" }));
      setAssets(assetData.assets || []);
      setStatus(`${file.name} uploaded.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setBusy(false);
    }
  }

  async function streamReply(payload: Record<string, unknown>) {
    const controller = new AbortController();
    abortRef.current = controller;
    const res = await fetch("/api/niko/chat", {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || "Chat failed.");
    }
    const reader = res.body?.getReader();
    const decoder = new TextDecoder();
    let assistant = "";
    let nextChatId = chatId;
    let buffer = "";
    if (reader) {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data:")) continue;
          const raw = trimmed.slice(5).trim();
          if (!raw || raw === "[DONE]") continue;
          const json = JSON.parse(raw) as { token?: string; chatId?: string };
          if (json.chatId) nextChatId = json.chatId;
          if (json.token) {
            assistant += json.token;
            const snapshot = assistant;
            setMessages((current) => {
              const copy = [...current];
              copy[copy.length - 1] = { role: "assistant", content: snapshot };
              return copy;
            });
          }
        }
      }
    }
    setChatId(nextChatId);
    await refreshChats();
    if (nextChatId) {
      const data = await readJson(await fetch(`/api/niko/chats/${nextChatId}`, { cache: "no-store" }));
      setMessages(data.chat.messages || []);
    }
  }

  async function sendChat(event?: FormEvent, override?: string) {
    event?.preventDefault();
    const userText = (override ?? draft).trim();
    if (!userText || busy) return;
    setBusy(true);
    setError("");
    setDraft("");
    if (editingId) {
      setMessages((current) => {
        const index = current.findIndex((message) => message.id === editingId);
        const kept = index >= 0 ? current.slice(0, index) : current;
        return [...kept, { id: editingId, role: "user", content: userText }, { role: "assistant", content: "" }];
      });
    } else {
      setMessages((current) => [...current, { role: "user", content: userText }, { role: "assistant", content: "" }]);
    }
    try {
      try {
        await streamReply({
          chatId,
          message: userText,
          assetIds: pendingAssets.map((asset) => asset.id),
          model: preferredModel,
          editMessageId: editingId || undefined,
        });
      } catch (firstError) {
        if ((firstError as Error).name === "AbortError") throw firstError;
        await new Promise((resolve) => setTimeout(resolve, 1200));
        await streamReply({
          chatId,
          message: userText,
          assetIds: pendingAssets.map((asset) => asset.id),
          model: preferredModel,
          editMessageId: editingId || undefined,
        });
      }
      setPendingAssets([]);
      setEditingId(null);
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        const message = err instanceof Error ? err.message : "Chat failed.";
        setError(
          /turned off by the administrator/i.test(message)
            ? message
            : message || "Nico AI chat is temporarily unavailable. Please try again in a moment."
        );
      }
      setMessages((current) =>
        current.filter((message, index) => !(index === current.length - 1 && !message.content))
      );
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  }

  async function regenerate() {
    if (!chatId || busy) return;
    setBusy(true);
    setError("");
    setMessages((current) => {
      const copy = [...current];
      if (copy[copy.length - 1]?.role === "assistant") copy.pop();
      return [...copy, { role: "assistant", content: "" }];
    });
    try {
      await streamReply({ chatId, regenerate: true, model: preferredModel });
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        setError(err instanceof Error ? err.message : "Could not regenerate.");
      }
    } finally {
      setBusy(false);
    }
  }

  function stopGenerating() {
    abortRef.current?.abort();
    setBusy(false);
    setStatus("Stopped.");
  }

  function startVoice() {
    const Speech = (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognition; SpeechRecognition?: new () => SpeechRecognition })
      .SpeechRecognition || (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognition }).webkitSpeechRecognition;
    if (!Speech) {
      setError("Voice input is not supported in this browser.");
      return;
    }
    const recognition = new Speech();
    recognition.lang = "en-US";
    recognition.onresult = (event: SpeechRecognitionEvent) => {
      const text = event.results[0]?.[0]?.transcript || "";
      setDraft((current) => `${current} ${text}`.trim());
    };
    recognition.onend = () => setListening(false);
    recognition.start();
    setListening(true);
  }

  function speak(text: string) {
    if (!features.ttsEnabled || !window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
  }

  async function refreshAssets() {
    const assetData = await readJson(await fetch("/api/niko/assets", { cache: "no-store" }));
    setAssets(assetData.assets || []);
    return assetData.assets || [];
  }

  async function pollJob(jobId: string) {
    for (let i = 0; i < 60; i += 1) {
      const data = await readJson(await fetch(`/api/niko/jobs/${jobId}`, { cache: "no-store" }));
      if (data.job?.status === "succeeded") return data.job.asset as Asset;
      if (data.job?.status === "failed") throw new Error(data.job.error || "That job failed.");
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
    throw new Error("That job is taking too long. Please retry.");
  }

  async function runImageAction(payload: Record<string, unknown>) {
    setBusy(true);
    setError("");
    try {
      const data = await readJson(
        await fetch("/api/niko/images", {
          method: "POST",
          headers,
          body: JSON.stringify(payload),
        })
      );
      if (data.jobId) {
        const asset = await pollJob(data.jobId);
        setPreviewAsset(asset);
      } else if (data.asset) {
        setPreviewAsset(data.asset);
        setSelectedAssetId(data.asset.id);
      }
      await refreshAssets();
      setStatus("Image ready.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Image request failed.");
    } finally {
      setBusy(false);
    }
  }

  async function runVideoAction(payload: Record<string, unknown>) {
    setBusy(true);
    setError("");
    try {
      const data = await readJson(
        await fetch("/api/niko/videos", {
          method: "POST",
          headers,
          body: JSON.stringify(payload),
        })
      );
      const asset = data.jobId ? await pollJob(data.jobId) : data.asset;
      if (asset) setPreviewAsset(asset);
      await refreshAssets();
      setStatus("Video ready.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Video request failed.");
    } finally {
      setBusy(false);
    }
  }

  async function updateChat(id: string, patch: Record<string, unknown>) {
    await readJson(
      await fetch("/api/niko/chats", {
        method: "PATCH",
        headers,
        body: JSON.stringify({ id, ...patch }),
      })
    );
    await refreshChats();
    if (showArchived) await refreshChats(query, true);
  }

  const visibleChats = showArchived ? archivedChats : chats;
  const showWelcome = view === "chat" && !chatId && messages.length === 0;

  return (
    <div className="nico-shell">
      <aside className={`nico-sidebar ${sidebarOpen ? "open" : ""}`}>
        <div className="nico-brand">
          <span className="nico-mark">Ni</span>
          <div>
            <strong>Nico AI</strong>
            <small>Ask, write, and explore</small>
          </div>
        </div>
        <button className="nico-btn nico-btn-primary" type="button" onClick={newChat}>
          New Chat
        </button>
        <label className="nico-search">
          <span>Search chats</span>
          <input
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              refreshChats(event.target.value, showArchived).catch((err) => setError(err.message));
            }}
            placeholder="Find a conversation"
          />
        </label>
        <nav className="nico-nav">
          {(["chat", "image", "video", "library", "settings"] as View[]).map((id) => (
            <button
              key={id}
              type="button"
              className={view === id ? "active" : ""}
              onClick={() => {
                setView(id);
                setSidebarOpen(false);
                if (id === "library" || id === "image" || id === "video") {
                  refreshAssets().catch((err) => setError(err.message));
                }
              }}
            >
              {id[0].toUpperCase() + id.slice(1)}
            </button>
          ))}
        </nav>
        <button
          className="nico-archive-toggle"
          type="button"
          onClick={() => {
            const next = !showArchived;
            setShowArchived(next);
            refreshChats(query, next).catch((err) => setError(err.message));
          }}
        >
          {showArchived ? "Show active chats" : "Show archived"}
        </button>
        <div className="nico-history">
          {visibleChats.map((chat) => (
            <div key={chat.id} className={`nico-history-item ${chat.pinned ? "pinned" : ""}`}>
              <button type="button" onClick={() => openChat(chat.id)}>
                {chat.pinned ? "📌 " : ""}
                {chat.title}
              </button>
              <div className="nico-history-actions">
                <button
                  type="button"
                  onClick={() => {
                    const title = window.prompt("Rename chat", chat.title);
                    if (title) updateChat(chat.id, { title }).catch((err) => setError(err.message));
                  }}
                >
                  Rename
                </button>
                <button type="button" onClick={() => updateChat(chat.id, { pinned: !chat.pinned })}>
                  {chat.pinned ? "Unpin" : "Pin"}
                </button>
                <button type="button" onClick={() => updateChat(chat.id, { archived: !chat.archived })}>
                  {chat.archived ? "Unarchive" : "Archive"}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    fetch(`/api/niko/chats?id=${chat.id}`, {
                      method: "DELETE",
                      headers,
                    })
                      .then(readJson)
                      .then(() => {
                        if (chatId === chat.id) newChat();
                        return refreshChats(query, showArchived);
                      })
                      .catch((err) => setError(err.message))
                  }
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
        <a className="nico-home-link" href="/">
          Back to Hassaan FunLab
        </a>
      </aside>

      <main className="nico-main">
        <header className="nico-top">
          <button className="nico-menu" type="button" onClick={() => setSidebarOpen((open) => !open)}>
            Menu
          </button>
          <h1>Nico AI</h1>
          {isAdmin ? <a href="/nico-ai/admin">Admin</a> : null}
        </header>

        {error ? (
          <div className="nico-banner nico-error" role="alert">
            <span>{error}</span>
            <button type="button" onClick={() => setError("")}>
              Dismiss
            </button>
            <button type="button" onClick={() => bootstrap().catch((err) => setError(err.message))}>
              Retry
            </button>
          </div>
        ) : null}
        {status ? <div className="nico-banner">{status}</div> : null}

        {view === "chat" ? (
          <section className="nico-chat">
            {showWelcome ? (
              <div className="nico-welcome">
                <h2>Hi, I’m Nico AI. How can I help you today?</h2>
                {setupMessage ? <p className="nico-setup">{setupMessage}</p> : null}
                <div className="nico-suggestions">
                  {SUGGESTIONS.map((prompt) => (
                    <button key={prompt} type="button" onClick={() => sendChat(undefined, prompt)}>
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="nico-thread">
                {messages.map((message, index) => (
                  <article key={message.id || index} className={`nico-bubble ${message.role}`}>
                    {message.role === "assistant" ? (
                      <MarkdownView text={message.content || (busy ? "…" : "")} />
                    ) : (
                      <p>{message.content}</p>
                    )}
                    <div className="nico-message-actions">
                      {message.role === "assistant" && message.content ? (
                        <>
                          <button
                            type="button"
                            onClick={() => navigator.clipboard.writeText(message.content)}
                          >
                            Copy
                          </button>
                          {features.ttsEnabled ? (
                            <button type="button" onClick={() => speak(message.content)}>
                              Listen
                            </button>
                          ) : null}
                          {index === messages.length - 1 ? (
                            <button type="button" onClick={regenerate} disabled={busy}>
                              Regenerate
                            </button>
                          ) : null}
                        </>
                      ) : null}
                      {message.role === "user" && message.id ? (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(message.id || null);
                            setDraft(message.content);
                          }}
                        >
                          Edit
                        </button>
                      ) : null}
                    </div>
                  </article>
                ))}
                <div ref={bottomRef} />
              </div>
            )}
            <form className="nico-composer" onSubmit={sendChat}>
              {pendingAssets.length ? (
                <div className="nico-pending">
                  {pendingAssets.map((asset) => (
                    <span key={asset.id}>{asset.filename}</span>
                  ))}
                </div>
              ) : null}
              {editingId ? <p className="nico-editing">Editing a previous message</p> : null}
              <textarea
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder="Message Nico AI"
                rows={3}
              />
              <div className="nico-composer-actions">
                <input
                  ref={fileRef}
                  type="file"
                  hidden
                  accept="image/*,video/mp4,video/webm,.txt,.md,.csv,.json,.pdf"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) uploadFile(file);
                    event.target.value = "";
                  }}
                />
                {features.uploadsEnabled ? (
                  <button type="button" className="nico-btn" onClick={() => fileRef.current?.click()}>
                    Attach
                  </button>
                ) : null}
                {features.voiceEnabled ? (
                  <button type="button" className="nico-btn" onClick={startVoice}>
                    {listening ? "Listening…" : "Voice"}
                  </button>
                ) : null}
                {busy ? (
                  <button type="button" className="nico-btn" onClick={stopGenerating}>
                    Stop
                  </button>
                ) : (
                  <button className="nico-btn nico-btn-primary" type="submit">
                    {editingId ? "Resend" : "Send"}
                  </button>
                )}
              </div>
            </form>
          </section>
        ) : null}

        {view === "image" ? (
          <section className="nico-panel">
            <h2>Image tools</h2>
            {providers.image?.configured === false ? (
              <p className="nico-setup">{providers.image.setupMessage}</p>
            ) : null}
            <label>
              Image prompt
              <textarea
                value={imagePrompt}
                onChange={(event) => setImagePrompt(event.target.value)}
                rows={3}
                placeholder="A friendly robot reading a book"
              />
            </label>
            <button
              type="button"
              className="nico-btn nico-btn-primary"
              disabled={busy || !imagePrompt.trim()}
              onClick={() => runImageAction({ action: "generate", prompt: imagePrompt })}
            >
              Generate image
            </button>
            <label>
              Edit prompt
              <textarea
                value={editPrompt}
                onChange={(event) => setEditPrompt(event.target.value)}
                rows={3}
                placeholder="Make the apple bright green"
              />
            </label>
            <label>
              Source image
              <select value={selectedAssetId} onChange={(event) => setSelectedAssetId(event.target.value)}>
                <option value="">Choose an uploaded or generated image</option>
                {assets
                  .filter((asset) => asset.kind === "image")
                  .map((asset) => (
                    <option key={asset.id} value={asset.id}>
                      {asset.filename}
                    </option>
                  ))}
              </select>
            </label>
            <button
              type="button"
              className="nico-btn"
              disabled={busy || !selectedAssetId || !editPrompt.trim()}
              onClick={() => runImageAction({ action: "edit", assetId: selectedAssetId, prompt: editPrompt })}
            >
              Edit image
            </button>
            <button
              type="button"
              className="nico-btn"
              disabled={busy || (!selectedAssetId && !imagePrompt.trim())}
              onClick={() =>
                runImageAction({
                  action: "animate",
                  assetId: selectedAssetId || undefined,
                  prompt: imagePrompt || undefined,
                })
              }
            >
              Animate image
            </button>
            {previewAsset?.kind === "image" ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={previewAsset.url} alt={previewAsset.filename} />
            ) : null}
            {previewAsset?.kind === "video" ? <video src={previewAsset.url} controls /> : null}
          </section>
        ) : null}

        {view === "video" ? (
          <section className="nico-panel">
            <h2>Video tools</h2>
            {providers.video?.configured === false ? (
              <p className="nico-setup">{providers.video.setupMessage}</p>
            ) : null}
            <label>
              Video prompt
              <textarea
                value={videoPrompt}
                onChange={(event) => setVideoPrompt(event.target.value)}
                rows={3}
                placeholder="A red ball bouncing on a wooden table"
              />
            </label>
            <button
              type="button"
              className="nico-btn nico-btn-primary"
              disabled={busy || !videoPrompt.trim()}
              onClick={() => runVideoAction({ action: "generate", prompt: videoPrompt })}
            >
              Generate video
            </button>
            <label>
              Source image
              <select value={selectedAssetId} onChange={(event) => setSelectedAssetId(event.target.value)}>
                <option value="">Choose an image to animate into video</option>
                {assets
                  .filter((asset) => asset.kind === "image")
                  .map((asset) => (
                    <option key={asset.id} value={asset.id}>
                      {asset.filename}
                    </option>
                  ))}
              </select>
            </label>
            <button
              type="button"
              className="nico-btn"
              disabled={busy || !selectedAssetId}
              onClick={() =>
                runVideoAction({
                  action: "image-to-video",
                  assetId: selectedAssetId,
                  prompt: videoPrompt || "Bring this picture to life with gentle natural motion",
                })
              }
            >
              Image to video
            </button>
            {previewAsset?.kind === "video" ? <video src={previewAsset.url} controls /> : null}
          </section>
        ) : null}

        {view === "library" ? (
          <section className="nico-panel">
            <h2>Library</h2>
            <h3>Chats</h3>
            <ul>
              {chats.length === 0 ? <li>No chats yet.</li> : null}
              {chats.map((chat) => (
                <li key={chat.id}>
                  <button type="button" onClick={() => openChat(chat.id)}>
                    {chat.title}
                  </button>
                </li>
              ))}
            </ul>
            {(
              [
                ["Images", assets.filter((asset) => asset.kind === "image")],
                ["Documents", assets.filter((asset) => asset.kind === "document")],
                ["Generated files", assets.filter((asset) => asset.kind !== "image" && asset.kind !== "document")],
              ] as Array<[string, Asset[]]>
            ).map(([label, items]) => (
              <div key={label}>
                <h3>{label}</h3>
                <div className="nico-library">
                  {items.length === 0 ? <p>No {label.toLowerCase()} yet.</p> : null}
                  {items.map((asset) => (
                    <article key={asset.id} className="nico-card">
                      {asset.kind === "image" ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={asset.url} alt={asset.filename} />
                      ) : asset.kind === "video" ? (
                        <video src={asset.url} controls />
                      ) : (
                        <p>{asset.filename}</p>
                      )}
                      <strong>{asset.filename}</strong>
                      <a className="nico-btn" href={asset.downloadUrl}>
                        Download
                      </a>
                    </article>
                  ))}
                </div>
              </div>
            ))}
          </section>
        ) : null}

        {view === "settings" ? (
          <section className="nico-panel">
            <h2>Settings</h2>
            <label>
              Model
              <input
                list="nico-models"
                value={preferredModel}
                onChange={(event) => setPreferredModel(event.target.value)}
              />
              <datalist id="nico-models">
                <option value="gpt-4o-mini" />
                <option value="gpt-4o" />
                <option value="gpt-4.1-mini" />
              </datalist>
            </label>
            <label>
              Custom instructions
              <textarea
                value={customInstructions}
                onChange={(event) => setCustomInstructions(event.target.value)}
                rows={5}
                placeholder="Tell Nico how you like answers to be written."
              />
            </label>
            <button
              type="button"
              className="nico-btn nico-btn-primary"
              onClick={async () => {
                try {
                  await readJson(
                    await fetch("/api/niko/preferences", {
                      method: "PATCH",
                      headers,
                      body: JSON.stringify({ customInstructions, preferredModel }),
                    })
                  );
                  setStatus("Settings saved.");
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Could not save settings.");
                }
              }}
            >
              Save settings
            </button>
            <p>Nico AI usage depends on the connected provider. Provider limits still apply.</p>
          </section>
        ) : null}
      </main>
    </div>
  );
}

type SpeechRecognition = {
  lang: string;
  start: () => void;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onend: (() => void) | null;
};
type SpeechRecognitionEvent = {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
};
