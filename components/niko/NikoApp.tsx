"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { MarkdownView } from "@/components/niko/MarkdownView";

type ChatItem = { id: string; title: string; projectId?: string | null; updatedAt?: string };
type Message = { id?: string; role: string; content: string; attachments?: string[] };
type Asset = {
  id: string;
  kind: string;
  filename: string;
  mimeType: string;
  url: string;
  downloadUrl: string;
  shareToken?: string | null;
};
type Project = { id: string; name: string };
type Providers = {
  chat: { configured: boolean; model: string; setupMessage: string };
  image: { configured: boolean; model: string; setupMessage: string };
  video: { configured: boolean; model: string; setupMessage: string };
  storage: { mode: string; s3Configured: boolean };
};

type View = "chat" | "create" | "library" | "projects" | "settings";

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
  const [projects, setProjects] = useState<Project[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [providers, setProviders] = useState<Providers | null>(null);
  const [ffmpeg, setFfmpeg] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [unlimited, setUnlimited] = useState(false);
  const [query, setQuery] = useState("");
  const [chatId, setChatId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [pendingAssets, setPendingAssets] = useState<Asset[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [progress, setProgress] = useState(0);
  const [libraryFilter, setLibraryFilter] = useState("all");
  const [prompt, setPrompt] = useState("");
  const [selectedAsset, setSelectedAsset] = useState("");
  const [maskAsset, setMaskAsset] = useState("");
  const [audioAsset, setAudioAsset] = useState("");
  const [projectName, setProjectName] = useState("");
  const [chatModel, setChatModel] = useState("");
  const [imageModel, setImageModel] = useState("");
  const [videoModel, setVideoModel] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const headers = useMemo(
    () => ({ "Content-Type": "application/json", "x-csrf-token": csrf }),
    [csrf]
  );

  async function bootstrap() {
    const data = await readJson(await fetch("/api/niko/bootstrap", { cache: "no-store" }));
    setCsrf(data.csrfToken);
    setChats(data.chats || []);
    setProjects(data.projects || []);
    setAssets(data.assets || []);
    setProviders(data.providers);
    setFfmpeg(Boolean(data.ffmpeg));
    setIsAdmin(Boolean(data.isAdmin));
    setUnlimited(Boolean(data.unlimitedMode));
    setChatModel(data.settings?.chatModel || data.providers?.chat?.model || "");
    setImageModel(data.settings?.imageModel || data.providers?.image?.model || "");
    setVideoModel(data.settings?.videoModel || data.providers?.video?.model || "");
  }

  useEffect(() => {
    bootstrap().catch((err) => setError(err.message));
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, busy]);

  async function refreshLists() {
    const [chatData, assetData, projectData] = await Promise.all([
      readJson(await fetch(`/api/niko/chats?q=${encodeURIComponent(query)}`, { cache: "no-store" })),
      readJson(await fetch("/api/niko/assets", { cache: "no-store" })),
      readJson(await fetch("/api/niko/projects", { cache: "no-store" })),
    ]);
    setChats(chatData.chats || []);
    setAssets(assetData.assets || []);
    setProjects(projectData.projects || []);
  }

  async function openChat(id: string) {
    setError("");
    const data = await readJson(await fetch(`/api/niko/chats/${id}`, { cache: "no-store" }));
    setChatId(id);
    setMessages(data.chat.messages || []);
    setView("chat");
    setSidebarOpen(false);
  }

  async function newChat() {
    setChatId(null);
    setMessages([]);
    setPendingAssets([]);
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
      setSelectedAsset(data.asset.id);
      await refreshLists();
      setStatus(`${file.name} uploaded.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setBusy(false);
    }
  }

  async function sendChat(event?: FormEvent) {
    event?.preventDefault();
    if (!draft.trim() || busy) return;
    setBusy(true);
    setError("");
    const userText = draft.trim();
    setDraft("");
    setMessages((current) => [...current, { role: "user", content: userText }]);
    setMessages((current) => [...current, { role: "assistant", content: "" }]);
    try {
      const res = await fetch("/api/niko/chat", {
        method: "POST",
        headers,
        body: JSON.stringify({
          chatId,
          message: userText,
          assetIds: pendingAssets.map((asset) => asset.id),
          model: chatModel,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Chat failed.");
      }
      const reader = res.body?.getReader();
      const decoder = new TextDecoder();
      let assistant = "";
      let nextChatId = chatId;
      if (reader) {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          const chunk = decoder.decode(value, { stream: true });
          for (const line of chunk.split("\n")) {
            const trimmed = line.trim();
            if (!trimmed.startsWith("data:")) continue;
            const payload = trimmed.slice(5).trim();
            if (!payload || payload === "[DONE]") continue;
            const json = JSON.parse(payload) as { token?: string; chatId?: string };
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
      setPendingAssets([]);
      await refreshLists();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Chat failed.");
      setMessages((current) => current.filter((message, index) => !(index === current.length - 1 && !message.content)));
    } finally {
      setBusy(false);
    }
  }

  async function pollJob(jobId: string) {
    for (let i = 0; i < 60; i += 1) {
      const data = await readJson(await fetch(`/api/niko/jobs/${jobId}`, { cache: "no-store" }));
      setProgress(data.job.progress || 0);
      setStatus(`Working… ${data.job.progress || 0}%`);
      if (data.job.status === "succeeded") {
        await refreshLists();
        if (data.job.asset) setSelectedAsset(data.job.asset.id);
        setStatus("Done.");
        return data.job.asset as Asset | null;
      }
      if (data.job.status === "failed") {
        throw new Error(data.job.error || "The job failed.");
      }
      await new Promise((resolve) => setTimeout(resolve, 1500));
    }
    throw new Error("This is taking longer than expected. Please retry.");
  }

  async function runImage(action: string, extra: Record<string, unknown> = {}) {
    setBusy(true);
    setError("");
    setProgress(10);
    try {
      const data = await readJson(
        await fetch("/api/niko/images", {
          method: "POST",
          headers,
          body: JSON.stringify({
            action,
            prompt,
            assetId: selectedAsset || undefined,
            maskAssetId: maskAsset || undefined,
            model: imageModel,
            ...extra,
          }),
        })
      );
      if (data.jobId) {
        await pollJob(data.jobId);
      } else {
        await refreshLists();
        if (data.asset) setSelectedAsset(data.asset.id);
        setStatus("Image ready.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Image request failed.");
    } finally {
      setBusy(false);
      setProgress(0);
    }
  }

  async function runVideo(action: string, extra: Record<string, unknown> = {}) {
    setBusy(true);
    setError("");
    setProgress(8);
    try {
      const data = await readJson(
        await fetch("/api/niko/videos", {
          method: "POST",
          headers,
          body: JSON.stringify({
            action,
            prompt,
            assetId: selectedAsset || undefined,
            audioAssetId: audioAsset || undefined,
            model: videoModel,
            ...extra,
          }),
        })
      );
      await pollJob(data.jobId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Video request failed.");
    } finally {
      setBusy(false);
    }
  }

  async function shareAsset(asset: Asset) {
    try {
      const data = await readJson(
        await fetch(`/api/niko/assets/${asset.id}/share`, {
          method: "POST",
          headers,
          body: "{}",
        })
      );
      const url = `${window.location.origin}${data.sharePath}`;
      if (navigator.share) {
        await navigator.share({ title: asset.filename, url });
      } else {
        await navigator.clipboard.writeText(url);
        setStatus("Share link copied.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not share that file.");
    }
  }

  const filteredAssets = assets.filter((asset) =>
    libraryFilter === "all" ? true : asset.kind === libraryFilter
  );
  const showWelcome = view === "chat" && !chatId && messages.length === 0;

  return (
    <div className="niko-shell">
      <aside className={`niko-sidebar ${sidebarOpen ? "open" : ""}`}>
        <div className="niko-brand">
          <span className="niko-mark">N</span>
          <div>
            <strong>Niko AI</strong>
            <small>Create with Hassan</small>
          </div>
        </div>
        <button className="niko-btn niko-btn-primary" type="button" onClick={newChat}>
          New Chat
        </button>
        <label className="niko-search">
          <span>Search chats</span>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") refreshLists().catch((err) => setError(err.message));
            }}
            placeholder="Find a conversation"
          />
        </label>
        <nav className="niko-nav">
          {(
            [
              ["chat", "Chat"],
              ["create", "Create"],
              ["library", "Library"],
              ["projects", "Projects"],
              ["settings", "Settings"],
            ] as Array<[View, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={view === id ? "active" : ""}
              onClick={() => {
                setView(id);
                setSidebarOpen(false);
              }}
            >
              {label}
            </button>
          ))}
        </nav>
        <div className="niko-history">
          {chats.map((chat) => (
            <button key={chat.id} type="button" onClick={() => openChat(chat.id)}>
              {chat.title}
            </button>
          ))}
        </div>
        <a className="niko-home-link" href="/">
          Back to Hassan’s site
        </a>
      </aside>

      <main className="niko-main">
        <header className="niko-top">
          <button className="niko-menu" type="button" onClick={() => setSidebarOpen((open) => !open)}>
            Menu
          </button>
          <h1>{view === "chat" ? "Niko AI" : view[0].toUpperCase() + view.slice(1)}</h1>
          {isAdmin ? (
            <a className="niko-admin-link" href="/niko-ai/admin">
              Admin
            </a>
          ) : null}
        </header>

        {error ? (
          <div className="niko-banner niko-error" role="alert">
            <span>{error}</span>
            <button type="button" onClick={() => setError("")}>
              Dismiss
            </button>
            <button type="button" onClick={() => bootstrap().catch((err) => setError(err.message))}>
              Retry
            </button>
          </div>
        ) : null}
        {status ? <div className="niko-banner">{status}</div> : null}
        {busy || progress > 0 ? (
          <div className="niko-progress" aria-live="polite">
            <span style={{ width: `${Math.max(progress, busy ? 12 : 0)}%` }} />
          </div>
        ) : null}

        {view === "chat" ? (
          <section className="niko-chat">
            {showWelcome ? (
              <div className="niko-welcome">
                <p className="niko-kicker">A colorful creative studio</p>
                <h2>Welcome to Niko AI</h2>
                <p>Chat, create images, edit videos, and bring your ideas to life.</p>
                {!providers?.chat.configured ? (
                  <p className="niko-setup">{providers?.chat.setupMessage}</p>
                ) : null}
              </div>
            ) : (
              <div className="niko-thread">
                {messages.map((message, index) => (
                  <article key={message.id || index} className={`niko-bubble ${message.role}`}>
                    {message.role === "assistant" ? (
                      <MarkdownView text={message.content || "…"} />
                    ) : (
                      <p>{message.content}</p>
                    )}
                  </article>
                ))}
                <div ref={bottomRef} />
              </div>
            )}
            <form className="niko-composer" onSubmit={sendChat}>
              {pendingAssets.length ? (
                <div className="niko-pending">
                  {pendingAssets.map((asset) => (
                    <span key={asset.id}>{asset.filename}</span>
                  ))}
                </div>
              ) : null}
              <textarea
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder="Ask Niko anything friendly and creative…"
                rows={3}
              />
              <div className="niko-composer-actions">
                <input
                  ref={fileRef}
                  type="file"
                  hidden
                  accept="image/*,.txt,.md,.csv,.json,.pdf,video/mp4,video/webm,audio/*"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) uploadFile(file);
                    event.target.value = "";
                  }}
                />
                <button type="button" className="niko-btn" onClick={() => fileRef.current?.click()}>
                  Attach
                </button>
                <button className="niko-btn niko-btn-primary" type="submit" disabled={busy}>
                  {busy ? "Sending…" : "Send"}
                </button>
              </div>
            </form>
          </section>
        ) : null}

        {view === "create" ? (
          <section className="niko-panel">
            <h2>Create and edit</h2>
            <p>Generate pictures, edit uploads, animate stills, and trim videos.</p>
            {!providers?.image.configured ? <p className="niko-setup">{providers?.image.setupMessage}</p> : null}
            {!providers?.video.configured ? <p className="niko-setup">{providers?.video.setupMessage}</p> : null}
            {!ffmpeg ? <p className="niko-setup">Video editing will work after FFmpeg is installed on the server.</p> : null}
            <label>
              Prompt
              <textarea value={prompt} onChange={(event) => setPrompt(event.target.value)} rows={3} />
            </label>
            <label>
              Choose a file from Library
              <select value={selectedAsset} onChange={(event) => setSelectedAsset(event.target.value)}>
                <option value="">Select a file</option>
                {assets.map((asset) => (
                  <option key={asset.id} value={asset.id}>
                    {asset.kind}: {asset.filename}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Mask image
              <select value={maskAsset} onChange={(event) => setMaskAsset(event.target.value)}>
                <option value="">No mask</option>
                {assets
                  .filter((asset) => asset.kind === "image")
                  .map((asset) => (
                    <option key={asset.id} value={asset.id}>
                      {asset.filename}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Replacement audio
              <select value={audioAsset} onChange={(event) => setAudioAsset(event.target.value)}>
                <option value="">No audio</option>
                {assets
                  .filter((asset) => asset.kind === "audio")
                  .map((asset) => (
                    <option key={asset.id} value={asset.id}>
                      {asset.filename}
                    </option>
                  ))}
              </select>
            </label>
            <div className="niko-actions">
              <button type="button" className="niko-btn niko-btn-primary" disabled={busy} onClick={() => runImage("generate")}>
                Generate image
              </button>
              <button type="button" className="niko-btn" disabled={busy} onClick={() => runImage("edit")}>
                Edit with prompt
              </button>
              <button type="button" className="niko-btn" disabled={busy} onClick={() => runImage("mask")}>
                Apply mask
              </button>
              <button type="button" className="niko-btn" disabled={busy} onClick={() => runImage("resize", { width: 512, height: 512 })}>
                Resize image
              </button>
              <button type="button" className="niko-btn" disabled={busy} onClick={() => runImage("background")}>
                Remove background
              </button>
              <button type="button" className="niko-btn" disabled={busy} onClick={() => runImage("style", { style: prompt || "vivid" })}>
                Change style
              </button>
              <button type="button" className="niko-btn" disabled={busy} onClick={() => runImage("animate")}>
                Animate image
              </button>
              <button type="button" className="niko-btn niko-btn-primary" disabled={busy} onClick={() => runVideo("generate")}>
                Generate video
              </button>
              <button type="button" className="niko-btn" disabled={busy} onClick={() => runVideo("trim", { start: 0, end: 3 })}>
                Trim 3s
              </button>
              <button type="button" className="niko-btn" disabled={busy} onClick={() => runVideo("compress")}>
                Compress video
              </button>
              <button type="button" className="niko-btn" disabled={busy} onClick={() => runVideo("resize", { width: 640, height: 360 })}>
                Resize video
              </button>
              <button
                type="button"
                className="niko-btn"
                disabled={busy}
                onClick={() =>
                  runVideo("merge", {
                    extraAssetIds: assets.filter((asset) => asset.kind === "video" && asset.id !== selectedAsset).slice(0, 1).map((asset) => asset.id),
                  })
                }
              >
                Merge videos
              </button>
              <button
                type="button"
                className="niko-btn"
                disabled={busy}
                onClick={() => runVideo("subtitles", { srt: "1\n00:00:00,000 --> 00:00:02,500\nMade with Niko AI\n" })}
              >
                Add subtitles
              </button>
              <button type="button" className="niko-btn" disabled={busy} onClick={() => runVideo("audio")}>
                Replace audio
              </button>
            </div>
          </section>
        ) : null}

        {view === "library" ? (
          <section className="niko-panel">
            <h2>Library</h2>
            <div className="niko-filters">
              {["all", "image", "video", "document", "audio"].map((kind) => (
                <button
                  key={kind}
                  type="button"
                  className={libraryFilter === kind ? "active" : ""}
                  onClick={() => setLibraryFilter(kind)}
                >
                  {kind}
                </button>
              ))}
            </div>
            <div className="niko-library">
              {filteredAssets.length === 0 ? <p>No files yet. Upload or create something first.</p> : null}
              {filteredAssets.map((asset) => (
                <article key={asset.id} className="niko-card">
                  {asset.kind === "image" ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={asset.url} alt={asset.filename} />
                  ) : asset.kind === "video" ? (
                    <video src={asset.url} controls />
                  ) : (
                    <p>{asset.filename}</p>
                  )}
                  <strong>{asset.filename}</strong>
                  <div className="niko-card-actions">
                    <a className="niko-btn" href={asset.downloadUrl}>
                      Download
                    </a>
                    <button type="button" className="niko-btn" onClick={() => shareAsset(asset)}>
                      Share
                    </button>
                  </div>
                </article>
              ))}
            </div>
            <h3>Saved chats</h3>
            <ul>
              {chats.map((chat) => (
                <li key={chat.id}>
                  <button type="button" onClick={() => openChat(chat.id)}>
                    {chat.title}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {view === "projects" ? (
          <section className="niko-panel">
            <h2>Projects</h2>
            <form
              className="niko-inline"
              onSubmit={async (event) => {
                event.preventDefault();
                try {
                  await readJson(
                    await fetch("/api/niko/projects", {
                      method: "POST",
                      headers,
                      body: JSON.stringify({ name: projectName }),
                    })
                  );
                  setProjectName("");
                  await refreshLists();
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Could not create project.");
                }
              }}
            >
              <input
                value={projectName}
                onChange={(event) => setProjectName(event.target.value)}
                placeholder="Project name"
              />
              <button className="niko-btn niko-btn-primary" type="submit">
                Add project
              </button>
            </form>
            <div className="niko-library">
              {projects.map((project) => (
                <article key={project.id} className="niko-card">
                  <strong>{project.name}</strong>
                  <button
                    type="button"
                    className="niko-btn"
                    onClick={async () => {
                      if (!chatId && !selectedAsset) {
                        setError("Open a chat or select a file first.");
                        return;
                      }
                      await readJson(
                        await fetch("/api/niko/projects", {
                          method: "POST",
                          headers,
                          body: JSON.stringify({
                            projectId: project.id,
                            chatId,
                            assetId: selectedAsset || undefined,
                          }),
                        })
                      );
                      setStatus(`Saved to ${project.name}.`);
                    }}
                  >
                    Add current chat or file
                  </button>
                </article>
              ))}
            </div>
          </section>
        ) : null}

        {view === "settings" ? (
          <section className="niko-panel">
            <h2>Settings</h2>
            <p>Choose the model names Niko should ask the connected providers to use.</p>
            <label>
              Chat model
              <input value={chatModel} onChange={(event) => setChatModel(event.target.value)} />
            </label>
            <label>
              Image model
              <input value={imageModel} onChange={(event) => setImageModel(event.target.value)} />
            </label>
            <label>
              Video model
              <input value={videoModel} onChange={(event) => setVideoModel(event.target.value)} />
            </label>
            <button
              type="button"
              className="niko-btn niko-btn-primary"
              onClick={async () => {
                try {
                  await readJson(
                    await fetch("/api/niko/settings", {
                      method: "PATCH",
                      headers,
                      body: JSON.stringify({ chatModel, imageModel, videoModel }),
                    })
                  );
                  setStatus("Settings saved.");
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Could not save settings.");
                }
              }}
            >
              Save models
            </button>
            <div className="niko-setup">
              <p>Chat provider: {providers?.chat.configured ? "connected" : "needs setup"}</p>
              <p>Image provider: {providers?.image.configured ? "connected" : "needs setup"}</p>
              <p>Video provider: {providers?.video.configured ? "connected" : "needs setup"}</p>
              <p>Storage: {providers?.storage.mode === "s3-compatible" ? "S3-compatible" : "secure server storage"}</p>
              {unlimited ? (
                <p>
                  Unlimited Mode is on for the owner. This removes Niko AI app quotas only. External
                  providers still apply their own limits.
                </p>
              ) : (
                <p>App quotas apply to visitors. Provider limits always apply.</p>
              )}
            </div>
          </section>
        ) : null}
      </main>
    </div>
  );
}
