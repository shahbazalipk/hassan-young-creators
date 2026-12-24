"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { MarkdownView } from "@/components/niko/MarkdownView";

type ChatItem = {
  id: string;
  title: string;
  pinned?: boolean;
  archived?: boolean;
  projectId?: string | null;
  updatedAt?: string;
};
type Message = {
  id?: string;
  role: string;
  content: string;
  attachments?: string[];
  feedback?: string;
};
type Asset = {
  id: string;
  kind: string;
  filename: string;
  mimeType: string;
  url: string;
  downloadUrl: string;
  favorite?: boolean;
  source?: string;
  chatId?: string | null;
};
type Project = { id: string; name: string };
type Features = { voiceEnabled: boolean; uploadsEnabled: boolean; ttsEnabled: boolean };
type View = "chat" | "library" | "projects" | "settings" | "profile";
type Theme = "light" | "dark" | "system";
type LibraryFilter = "all" | "images" | "videos" | "documents" | "uploaded" | "generated" | "favorites";
type ProviderInfo = { configured?: boolean; enabled?: boolean; disabledByAdmin?: boolean; setupMessage?: string };
type Profile = { signedIn?: boolean; displayName?: string; email?: string };

const LIBRARY_FILTERS: Array<[LibraryFilter, string]> = [
  ["all", "All Files"],
  ["images", "Images"],
  ["videos", "Videos"],
  ["documents", "Documents"],
  ["uploaded", "Uploaded Files"],
  ["generated", "Generated Files"],
  ["favorites", "Favorites"],
];

async function readJson(res: Response) {
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) {
    throw new Error(data.error || "Something went wrong. Please retry.");
  }
  return data;
}

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function groupChats(chats: ChatItem[]) {
  const today = startOfDay(new Date());
  const yesterday = today - 86_400_000;
  const week = today - 6 * 86_400_000;
  const pinned = chats.filter((chat) => chat.pinned);
  const rest = chats.filter((chat) => !chat.pinned);
  const bucket = (chat: ChatItem) => {
    const time = chat.updatedAt ? new Date(chat.updatedAt).getTime() : 0;
    if (time >= today) return "Today";
    if (time >= yesterday) return "Yesterday";
    if (time >= week) return "Previous 7 Days";
    return "Older Conversations";
  };
  return {
    pinned,
    groups: ["Today", "Yesterday", "Previous 7 Days", "Older Conversations"].map((label) => ({
      label,
      chats: rest.filter((chat) => bucket(chat) === label),
    })),
  };
}

function resolvedTheme(theme: Theme) {
  if (theme !== "system") return theme;
  if (typeof window === "undefined") return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function NekoApp() {
  const [csrf, setCsrf] = useState("");
  const [view, setView] = useState<View>("chat");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [chats, setChats] = useState<ChatItem[]>([]);
  const [archivedChats, setArchivedChats] = useState<ChatItem[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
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
  const [previewAsset, setPreviewAsset] = useState<Asset | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [profile, setProfile] = useState<Profile>({ displayName: "Guest" });
  const [features, setFeatures] = useState<Features>({
    voiceEnabled: true,
    uploadsEnabled: true,
    ttsEnabled: true,
  });
  const [customInstructions, setCustomInstructions] = useState("");
  const [preferredModel, setPreferredModel] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [voiceChat, setVoiceChat] = useState(false);
  const [plusOpen, setPlusOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [libraryFilter, setLibraryFilter] = useState<LibraryFilter>("all");
  const [theme, setTheme] = useState<Theme>("system");
  const [dragging, setDragging] = useState(false);
  const [showJump, setShowJump] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [ready, setReady] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const photoRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLInputElement>(null);
  const docRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const threadRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const voiceChatRef = useRef(false);

  const headers = useMemo(
    () => ({ "Content-Type": "application/json", "x-csrf-token": csrf }),
    [csrf]
  );
  const assetMap = useMemo(() => Object.fromEntries(assets.map((asset) => [asset.id, asset])), [assets]);
  const grouped = useMemo(() => groupChats(showArchived ? archivedChats : chats), [archivedChats, chats, showArchived]);
  const showWelcome = view === "chat" && !chatId && messages.length === 0;
  const appearance = resolvedTheme(theme);

  function resizeComposer() {
    const node = textareaRef.current;
    if (!node) return;
    node.style.height = "auto";
    node.style.height = `${Math.min(node.scrollHeight, 200)}px`;
  }

  async function bootstrap(statusOnly = false) {
    let lastError: Error | null = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const data = await readJson(await fetch("/api/niko/bootstrap", { cache: "no-store" }));
        setCsrf(data.csrfToken);
        setIsAdmin(data.isAdmin === true);
        setProviders(data.providers || {});
        setProfile(data.profile || { displayName: "Guest" });
        const chat = data.providers?.chat;
        const appOff = data.nicoEnabled === false || data.providers?.nicoEnabled === false;
        if (appOff || chat?.disabledByAdmin) {
          setSetupMessage(chat?.setupMessage || "Neko AI is turned off by the administrator.");
        } else {
          setSetupMessage("");
        }
        setFeatures(data.features || { voiceEnabled: true, uploadsEnabled: true, ttsEnabled: true });
        if (!statusOnly) {
          setChats(data.chats || []);
          setAssets(data.assets || []);
          setProjects(data.projects || []);
          setCustomInstructions(data.preferences?.customInstructions || "");
          setPreferredModel(data.preferences?.preferredModel || data.settings?.chatModel || "");
        }
        setError("");
        setReady(true);
        return;
      } catch (err) {
        lastError = err instanceof Error ? err : new Error("Neko AI could not connect. Retrying…");
        await new Promise((resolve) => setTimeout(resolve, 800 * (attempt + 1)));
      }
    }
    throw lastError || new Error("Neko AI could not connect. Please retry.");
  }

  useEffect(() => {
    const saved = (localStorage.getItem("neko-theme") as Theme | null) || "system";
    setTheme(saved);
    bootstrap().catch((err) => setError(err.message || "Neko AI could not connect. Please retry."));
    const recheck = () => {
      bootstrap(true).catch(() => setError("Neko AI could not connect. Please retry."));
    };
    window.addEventListener("focus", recheck);
    const timer = window.setInterval(recheck, 8000);
    return () => {
      window.removeEventListener("focus", recheck);
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    localStorage.setItem("neko-theme", theme);
  }, [theme]);

  useEffect(() => {
    resizeComposer();
  }, [draft]);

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

  async function refreshAssets() {
    const assetData = await readJson(await fetch("/api/niko/assets", { cache: "no-store" }));
    setAssets(assetData.assets || []);
    return (assetData.assets || []) as Asset[];
  }

  async function refreshProjects() {
    const data = await readJson(await fetch("/api/niko/projects", { cache: "no-store" }));
    setProjects(data.projects || []);
  }

  async function openChat(id: string) {
    setError("");
    const data = await readJson(await fetch(`/api/niko/chats/${id}`, { cache: "no-store" }));
    setChatId(id);
    setMessages(data.chat.messages || []);
    setView("chat");
    setSidebarOpen(false);
    await refreshAssets();
  }

  function newChat(attach?: Asset) {
    abortRef.current?.abort();
    setChatId(null);
    setMessages([]);
    setPendingAssets(attach ? [attach] : []);
    setDraft("");
    setEditingId(null);
    setView("chat");
    setSidebarOpen(false);
  }

  async function uploadFiles(files: FileList | File[]) {
    const list = Array.from(files);
    if (!list.length) return;
    setBusy(true);
    setError("");
    try {
      const uploaded: Asset[] = [];
      for (const file of list) {
        const form = new FormData();
        form.set("file", file);
        if (chatId) form.set("chatId", chatId);
        const res = await fetch("/api/niko/upload", {
          method: "POST",
          headers: { "x-csrf-token": csrf },
          body: form,
        });
        const data = await readJson(res);
        uploaded.push(data.asset);
      }
      setPendingAssets((current) => [...current, ...uploaded]);
      await refreshAssets();
      setStatus(uploaded.length === 1 ? `${uploaded[0].filename} attached.` : `${uploaded.length} files attached.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setBusy(false);
      setPlusOpen(false);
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
    const generated: Asset[] = [];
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
          const json = JSON.parse(raw) as { token?: string; chatId?: string; asset?: Asset };
          if (json.chatId) nextChatId = json.chatId;
          if (json.asset) {
            generated.push(json.asset);
            setAssets((current) => [json.asset!, ...current.filter((asset) => asset.id !== json.asset!.id)]);
          }
          if (json.token) assistant += json.token;
          if (json.token || json.asset) {
            const snapshot = assistant;
            const snapshotAssets = generated.map((asset) => asset.id);
            setMessages((current) => {
              const copy = [...current];
              copy[copy.length - 1] = {
                role: "assistant",
                content: snapshot,
                attachments: snapshotAssets,
              };
              return copy;
            });
          }
        }
      }
    }
    setChatId(nextChatId);
    await refreshChats();
    await refreshAssets();
    if (nextChatId) {
      const data = await readJson(await fetch(`/api/niko/chats/${nextChatId}`, { cache: "no-store" }));
      setMessages(data.chat.messages || []);
    }
    return assistant;
  }

  async function sendChat(event?: FormEvent, override?: string) {
    event?.preventDefault();
    const userText = (override ?? draft).trim();
    if ((!userText && pendingAssets.length === 0) || busy) return;
    if (!csrf) {
      setError("Neko AI is still connecting. Please wait a moment and try again.");
      return;
    }
    setBusy(true);
    setError("");
    setDraft("");
    const outgoing = pendingAssets;
    if (editingId) {
      setMessages((current) => {
        const index = current.findIndex((message) => message.id === editingId);
        const kept = index >= 0 ? current.slice(0, index) : current;
        return [
          ...kept,
          { id: editingId, role: "user", content: userText, attachments: outgoing.map((asset) => asset.id) },
          { role: "assistant", content: "" },
        ];
      });
    } else {
      setMessages((current) => [
        ...current,
        { role: "user", content: userText, attachments: outgoing.map((asset) => asset.id) },
        { role: "assistant", content: "" },
      ]);
    }
    try {
      let reply = "";
      try {
        reply = await streamReply({
          chatId,
          message: userText,
          assetIds: outgoing.map((asset) => asset.id),
          model: preferredModel,
          editMessageId: editingId || undefined,
        });
      } catch (firstError) {
        if ((firstError as Error).name === "AbortError") throw firstError;
        await new Promise((resolve) => setTimeout(resolve, 1200));
        reply = await streamReply({
          chatId,
          message: userText,
          assetIds: outgoing.map((asset) => asset.id),
          model: preferredModel,
          editMessageId: editingId || undefined,
        });
      }
      setPendingAssets([]);
      setEditingId(null);
      if (voiceChatRef.current && reply) speak(reply, true);
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        const message = err instanceof Error ? err.message : "Chat failed.";
        setError(
          /turned off by the administrator/i.test(message)
            ? message
            : message || "Neko AI chat is temporarily unavailable. Please try again in a moment."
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

  function getSpeech() {
    return (
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognition; SpeechRecognition?: new () => SpeechRecognition })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognition }).webkitSpeechRecognition
    );
  }

  function startVoice(conversation = false) {
    const Speech = getSpeech();
    if (!Speech) {
      setError("Voice input is not supported in this browser.");
      return;
    }
    const recognition = new Speech();
    recognition.lang = "en-US";
    recognition.onresult = (event: SpeechRecognitionEvent) => {
      const text = event.results[0]?.[0]?.transcript || "";
      if (conversation) {
        setDraft(text);
        void sendChat(undefined, text);
      } else {
        setDraft((current) => `${current} ${text}`.trim());
      }
    };
    recognition.onend = () => setListening(false);
    recognitionRef.current = recognition;
    recognition.start();
    setListening(true);
  }

  function toggleVoiceChat() {
    if (voiceChat) {
      voiceChatRef.current = false;
      setVoiceChat(false);
      recognitionRef.current?.stop?.();
      window.speechSynthesis?.cancel();
      setListening(false);
      return;
    }
    voiceChatRef.current = true;
    setVoiceChat(true);
    startVoice(true);
  }

  function speak(text: string, continueVoice = false) {
    if (!features.ttsEnabled || !window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.onend = () => {
      if (continueVoice && voiceChatRef.current) startVoice(true);
    };
    window.speechSynthesis.speak(utterance);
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

  async function updateAsset(id: string, patch: Record<string, unknown>) {
    await readJson(
      await fetch("/api/niko/assets", {
        method: "PATCH",
        headers,
        body: JSON.stringify({ id, ...patch }),
      })
    );
    await refreshAssets();
  }

  async function shareAsset(asset: Asset) {
    const data = await readJson(
      await fetch(`/api/niko/assets/${asset.id}/share`, {
        method: "POST",
        headers,
      })
    );
    const url = `${window.location.origin}${data.sharePath}`;
    await navigator.clipboard.writeText(url);
    setStatus("Share link copied.");
  }

  const visibleLibrary = assets.filter((asset) => {
    if (libraryFilter === "images") return asset.kind === "image";
    if (libraryFilter === "videos") return asset.kind === "video";
    if (libraryFilter === "documents") return asset.kind === "document";
    if (libraryFilter === "uploaded") return asset.source !== "generated";
    if (libraryFilter === "generated") return asset.source === "generated";
    if (libraryFilter === "favorites") return asset.favorite;
    return true;
  });

  function renderAsset(asset: Asset, compact = false) {
    if (asset.kind === "image") {
      // eslint-disable-next-line @next/next/no-img-element
      return <img src={asset.url} alt={asset.filename} />;
    }
    if (asset.kind === "video") {
      return <video src={asset.url} controls={!compact} />;
    }
    return <p>{asset.filename}</p>;
  }

  function renderChatButton(chat: ChatItem) {
    return (
      <div key={chat.id} className={`neko-chat-item ${chatId === chat.id ? "active" : ""}`}>
        {renamingId === chat.id ? (
          <form
            className="neko-rename"
            onSubmit={(event) => {
              event.preventDefault();
              updateChat(chat.id, { title: renameValue }).catch((err) => setError(err.message));
              setRenamingId(null);
            }}
          >
            <input value={renameValue} onChange={(event) => setRenameValue(event.target.value)} autoFocus />
          </form>
        ) : (
          <button type="button" onClick={() => openChat(chat.id)}>
            {chat.title}
          </button>
        )}
        <div className="neko-chat-actions">
          <button
            type="button"
            onClick={() => {
              setRenamingId(chat.id);
              setRenameValue(chat.title);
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
              fetch(`/api/niko/chats?id=${chat.id}`, { method: "DELETE", headers })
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
    );
  }

  return (
    <div
      className={`neko-shell ${collapsed ? "collapsed" : ""} ${dragging ? "neko-drop" : ""}`}
      data-theme={appearance}
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        if (event.dataTransfer.files.length) void uploadFiles(event.dataTransfer.files);
      }}
    >
      <aside className={`neko-sidebar ${sidebarOpen ? "open" : ""}`}>
        <div className="neko-brand">
          <div className="neko-logo">
            <span className="neko-mark">Ne</span>
            <div>
              <strong>Neko AI</strong>
              <small>What can I help with?</small>
            </div>
          </div>
          <button className="neko-icon-btn neko-hide-collapsed" type="button" onClick={() => setCollapsed((value) => !value)}>
            ⟨
          </button>
        </div>
        <button className="neko-btn neko-btn-primary" type="button" onClick={() => newChat()}>
          New Chat
        </button>
        <label className="neko-search">
          <span className="neko-hide-collapsed">Search Chats</span>
          <input
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              refreshChats(event.target.value, showArchived).catch((err) => setError(err.message));
            }}
            placeholder="Search chats"
          />
        </label>
        <nav className="neko-nav">
          <button type="button" className={view === "library" ? "active" : ""} onClick={() => { setView("library"); setSidebarOpen(false); refreshAssets().catch((err) => setError(err.message)); }}>
            Library
          </button>
          <button type="button" className={view === "projects" ? "active" : ""} onClick={() => { setView("projects"); setSidebarOpen(false); refreshProjects().catch((err) => setError(err.message)); }}>
            Projects
          </button>
          <button type="button" onClick={() => { const next = !showArchived; setShowArchived(next); refreshChats(query, next).catch((err) => setError(err.message)); }}>
            {showArchived ? "Active chats" : "Archived chats"}
          </button>
        </nav>
        <div className="neko-history">
          {grouped.pinned.length ? (
            <section className="neko-group">
              <h3>Pinned Chats</h3>
              {grouped.pinned.map(renderChatButton)}
            </section>
          ) : null}
          {grouped.groups.map((group) =>
            group.chats.length ? (
              <section key={group.label} className="neko-group">
                <h3>{group.label}</h3>
                {group.chats.map(renderChatButton)}
              </section>
            ) : null
          )}
        </div>
        <nav className="neko-nav">
          <button type="button" className={view === "settings" ? "active" : ""} onClick={() => { setView("settings"); setSidebarOpen(false); }}>
            Settings
          </button>
          {isAdmin ? (
            <a className="neko-btn" href="/neko-ai/admin">
              Admin
            </a>
          ) : null}
        </nav>
        <button className="neko-profile" type="button" aria-label="User Profile" onClick={() => { setView("profile"); setSidebarOpen(false); }}>
          <span className="neko-mark">{(profile.displayName || "G").slice(0, 1)}</span>
          <span>
            <strong>{profile.displayName || "Guest"}</strong>
            <small>{profile.signedIn ? profile.email : "Private guest workspace"}</small>
          </span>
        </button>
      </aside>

      <main className="neko-main">
        <header className="neko-top">
          <button className="neko-menu" type="button" onClick={() => setSidebarOpen((open) => !open)} aria-label="Menu">
            ☰
          </button>
          <h1>Neko AI</h1>
          <div>
            {collapsed ? (
              <button className="neko-btn" type="button" onClick={() => setCollapsed(false)}>
                Show sidebar
              </button>
            ) : null}
            <a className="neko-btn" href="/">
              Hassaan FunLab
            </a>
          </div>
        </header>

        {error ? (
          <div className="neko-banner neko-error" role="alert">
            <span>{error}</span>
            <button type="button" onClick={() => setError("")}>Dismiss</button>
            <button type="button" onClick={() => bootstrap().catch((err) => setError(err.message))}>Retry</button>
          </div>
        ) : null}
        {status ? <div className="neko-banner">{status}</div> : null}

        {view === "chat" ? (
          <section className="neko-chat">
            {showWelcome ? (
              <div className="neko-welcome">
                <h2>What can I help with?</h2>
                {setupMessage ? <p className="neko-setup">{setupMessage}</p> : null}
              </div>
            ) : (
              <div
                className="neko-thread"
                ref={threadRef}
                onScroll={(event) => {
                  const node = event.currentTarget;
                  setShowJump(node.scrollHeight - node.scrollTop - node.clientHeight > 120);
                }}
              >
                {messages.map((message, index) => (
                  <article key={message.id || index} className={`neko-bubble ${message.role}`}>
                    <div className="neko-bubble-body">
                      {message.attachments?.length ? (
                        <div className="neko-thumbs">
                          {message.attachments.map((id) => {
                            const asset = assetMap[id];
                            if (!asset) return null;
                            return (
                              <button key={id} type="button" className="neko-thumb" onClick={() => setPreviewAsset(asset)}>
                                {renderAsset(asset, true)}
                              </button>
                            );
                          })}
                        </div>
                      ) : null}
                      {message.role === "assistant" ? (
                        <MarkdownView text={message.content || (busy ? "…" : "")} />
                      ) : (
                        <p>{message.content}</p>
                      )}
                    </div>
                    <div className="neko-message-actions">
                      {message.role === "assistant" && message.content ? (
                        <>
                          <button type="button" onClick={() => navigator.clipboard.writeText(message.content)}>Copy</button>
                          {features.ttsEnabled ? <button type="button" onClick={() => speak(message.content)}>Read aloud</button> : null}
                          {index === messages.length - 1 ? (
                            <button type="button" onClick={regenerate} disabled={busy}>Regenerate</button>
                          ) : null}
                          {message.id ? (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  fetch("/api/niko/messages", {
                                    method: "PATCH",
                                    headers,
                                    body: JSON.stringify({ id: message.id, feedback: "like" }),
                                  })
                                    .then(readJson)
                                    .then((data) =>
                                      setMessages((current) =>
                                        current.map((item) => (item.id === message.id ? { ...item, feedback: data.message.feedback } : item))
                                      )
                                    )
                                    .catch((err) => setError(err.message))
                                }
                              >
                                {message.feedback === "like" ? "Liked" : "Like"}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  fetch("/api/niko/messages", {
                                    method: "PATCH",
                                    headers,
                                    body: JSON.stringify({ id: message.id, feedback: "dislike" }),
                                  })
                                    .then(readJson)
                                    .then((data) =>
                                      setMessages((current) =>
                                        current.map((item) => (item.id === message.id ? { ...item, feedback: data.message.feedback } : item))
                                      )
                                    )
                                    .catch((err) => setError(err.message))
                                }
                              >
                                {message.feedback === "dislike" ? "Disliked" : "Dislike"}
                              </button>
                            </>
                          ) : null}
                          {message.attachments?.map((id) => {
                            const asset = assetMap[id];
                            return asset ? (
                              <a key={id} href={asset.downloadUrl}>
                                Download
                              </a>
                            ) : null;
                          })}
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

            {showJump ? (
              <button className="neko-scroll-bottom" type="button" onClick={() => bottomRef.current?.scrollIntoView({ behavior: "smooth" })}>
                ↓
              </button>
            ) : null}

            <div className="neko-composer-wrap">
              <form className="neko-composer" onSubmit={sendChat}>
                {plusOpen ? (
                  <div className="neko-plus-menu">
                    <button type="button" onClick={() => photoRef.current?.click()}>Upload Photos</button>
                    <button type="button" onClick={() => videoRef.current?.click()}>Upload Videos</button>
                    <button type="button" onClick={() => fileRef.current?.click()}>Upload Files</button>
                    <button type="button" onClick={() => { setLibraryOpen(true); setPlusOpen(false); refreshAssets().catch((err) => setError(err.message)); }}>Choose from Library</button>
                    <button type="button" onClick={() => cameraRef.current?.click()}>Camera</button>
                    <button type="button" onClick={() => docRef.current?.click()}>Upload Documents</button>
                  </div>
                ) : null}
                {pendingAssets.length ? (
                  <div className="neko-attach-preview">
                    {pendingAssets.map((asset) => (
                      <div key={asset.id} className="neko-thumb">
                        {renderAsset(asset, true)}
                        <button
                          type="button"
                          className="neko-remove"
                          onClick={() => setPendingAssets((current) => current.filter((item) => item.id !== asset.id))}
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                ) : null}
                {editingId ? <p className="neko-muted">Editing a previous message</p> : null}
                <textarea
                  ref={textareaRef}
                  value={draft}
                  disabled={!ready}
                  onChange={(event) => setDraft(event.target.value)}
                  onPaste={(event) => {
                    const files = Array.from(event.clipboardData.files || []);
                    if (files.length) {
                      event.preventDefault();
                      void uploadFiles(files);
                    }
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.shiftKey) {
                      event.preventDefault();
                      void sendChat();
                    }
                  }}
                  placeholder="Message Neko AI"
                  rows={1}
                />
                <div className="neko-composer-bar">
                  <div className="neko-composer-left">
                    {features.uploadsEnabled ? (
                      <button className="neko-icon-btn" type="button" onClick={() => setPlusOpen((open) => !open)} aria-label="Add attachment">
                        +
                      </button>
                    ) : null}
                  </div>
                  <div className="neko-composer-right">
                    {features.voiceEnabled ? (
                      <button className="neko-icon-btn" type="button" onClick={() => startVoice(false)} aria-label="Microphone">
                        {listening && !voiceChat ? "●" : "🎤"}
                      </button>
                    ) : null}
                    {features.voiceEnabled ? (
                      <button className="neko-icon-btn" type="button" onClick={toggleVoiceChat} aria-label="Voice conversation">
                        {voiceChat ? "◉" : "◎"}
                      </button>
                    ) : null}
                    {busy ? (
                      <button className="neko-send" type="button" onClick={stopGenerating} aria-label="Stop generating">
                        ■
                      </button>
                    ) : (
                      <button className="neko-send" type="submit" aria-label="Send" disabled={!ready}>
                        ↑
                      </button>
                    )}
                  </div>
                </div>
                <input ref={photoRef} type="file" hidden multiple accept="image/*" onChange={(event) => { if (event.target.files) void uploadFiles(event.target.files); event.target.value = ""; }} />
                <input ref={videoRef} type="file" hidden multiple accept="video/mp4,video/webm,video/quicktime" onChange={(event) => { if (event.target.files) void uploadFiles(event.target.files); event.target.value = ""; }} />
                <input ref={fileRef} type="file" hidden multiple accept="image/*,video/mp4,video/webm,.txt,.md,.csv,.json,.pdf,audio/*" onChange={(event) => { if (event.target.files) void uploadFiles(event.target.files); event.target.value = ""; }} />
                <input ref={docRef} type="file" hidden multiple accept=".txt,.md,.csv,.json,.pdf,application/pdf,text/plain" onChange={(event) => { if (event.target.files) void uploadFiles(event.target.files); event.target.value = ""; }} />
                <input ref={cameraRef} type="file" hidden accept="image/*" capture="environment" onChange={(event) => { if (event.target.files) void uploadFiles(event.target.files); event.target.value = ""; }} />
              </form>
            </div>
          </section>
        ) : null}

        {view === "library" || libraryOpen ? (
          <section className={libraryOpen ? "neko-overlay" : "neko-panel"}>
            <div className={libraryOpen ? "neko-preview-media" : undefined}>
              <h2>Library</h2>
              <div className="neko-library-toolbar">
                {LIBRARY_FILTERS.map(([id, label]) => (
                  <button key={id} type="button" className={libraryFilter === id ? "active" : ""} onClick={() => setLibraryFilter(id)}>
                    {label}
                  </button>
                ))}
                {libraryOpen ? <button type="button" onClick={() => setLibraryOpen(false)}>Close</button> : null}
              </div>
              <div className="neko-library-grid">
                {visibleLibrary.length === 0 ? <p>No files in this category yet.</p> : null}
                {visibleLibrary.map((asset) => (
                  <article key={asset.id} className="neko-library-card">
                    <button type="button" onClick={() => setPreviewAsset(asset)}>
                      {renderAsset(asset, true)}
                    </button>
                    <strong>{asset.filename}</strong>
                    <div className="neko-card-actions">
                      <button type="button" onClick={() => setPreviewAsset(asset)}>Preview</button>
                      <a href={asset.downloadUrl}>Download</a>
                      <button type="button" onClick={() => { const filename = window.prompt("Rename file", asset.filename); if (filename) updateAsset(asset.id, { filename }).catch((err) => setError(err.message)); }}>Rename</button>
                      <button type="button" onClick={() => updateAsset(asset.id, { favorite: !asset.favorite }).catch((err) => setError(err.message))}>{asset.favorite ? "Unfavorite" : "Favorite"}</button>
                      <button type="button" onClick={() => shareAsset(asset).catch((err) => setError(err.message))}>Share</button>
                      <button type="button" onClick={() => { setPendingAssets((current) => [...current, asset]); setLibraryOpen(false); setView("chat"); setDraft((current) => current || (asset.kind === "image" ? "Edit this picture" : "Please look at this file")); }}>Edit</button>
                      {asset.chatId ? <button type="button" onClick={() => openChat(asset.chatId || "")}>Open conversation</button> : null}
                      <button type="button" onClick={() => newChat(asset)}>Use in new chat</button>
                      <button type="button" onClick={() => { setPendingAssets((current) => [...current, asset]); setLibraryOpen(false); setView("chat"); }}>Attach to current chat</button>
                      <button type="button" onClick={() => fetch(`/api/niko/assets?id=${asset.id}`, { method: "DELETE", headers }).then(readJson).then(() => refreshAssets()).catch((err) => setError(err.message))}>Delete</button>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </section>
        ) : null}

        {view === "projects" ? (
          <section className="neko-panel">
            <h2>Projects</h2>
            <button
              className="neko-btn neko-btn-primary"
              type="button"
              onClick={() => {
                const name = window.prompt("Project name", "New project");
                if (!name) return;
                fetch("/api/niko/projects", { method: "POST", headers, body: JSON.stringify({ name }) })
                  .then(readJson)
                  .then(() => refreshProjects())
                  .catch((err) => setError(err.message));
              }}
            >
              New project
            </button>
            {projects.length === 0 ? <p>No projects yet.</p> : null}
            {projects.map((project) => (
              <article key={project.id} className="neko-library-card">
                <strong>{project.name}</strong>
                {chatId ? (
                  <button
                    type="button"
                    onClick={() =>
                      fetch("/api/niko/projects", {
                        method: "POST",
                        headers,
                        body: JSON.stringify({ projectId: project.id, chatId }),
                      })
                        .then(readJson)
                        .then(() => setStatus("Chat added to project."))
                        .catch((err) => setError(err.message))
                    }
                  >
                    Add current chat
                  </button>
                ) : null}
              </article>
            ))}
          </section>
        ) : null}

        {view === "settings" ? (
          <section className="neko-panel">
            <h2>Settings</h2>
            <label>
              Theme
              <select value={theme} onChange={(event) => setTheme(event.target.value as Theme)}>
                <option value="light">Light mode</option>
                <option value="dark">Dark mode</option>
                <option value="system">System theme</option>
              </select>
            </label>
            <label>
              Model
              <input value={preferredModel} onChange={(event) => setPreferredModel(event.target.value)} />
            </label>
            <label>
              Custom instructions
              <textarea value={customInstructions} onChange={(event) => setCustomInstructions(event.target.value)} rows={5} />
            </label>
            <button
              type="button"
              className="neko-btn neko-btn-primary"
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
            <p>Neko AI uses the connected providers. Provider limits still apply.</p>
            {providers.image?.setupMessage ? <p>{providers.image.setupMessage}</p> : null}
          </section>
        ) : null}

        {view === "profile" ? (
          <section className="neko-panel">
            <h2>User Profile</h2>
            <p>{profile.displayName || "Guest"}</p>
            <p className="neko-muted">{profile.signedIn ? profile.email : "Your chats and library stay private in this browser workspace."}</p>
            {profile.signedIn ? null : <a className="neko-btn neko-btn-primary" href="/login">Sign in</a>}
            <a className="neko-btn" href="/">Back to Hassaan FunLab</a>
          </section>
        ) : null}
      </main>

      {previewAsset ? (
        <div className="neko-overlay" onClick={() => setPreviewAsset(null)}>
          <div className="neko-preview-media" onClick={(event) => event.stopPropagation()}>
            {renderAsset(previewAsset)}
            <p>{previewAsset.filename}</p>
            <a href={previewAsset.downloadUrl}>Download</a>
            <button type="button" onClick={() => setPreviewAsset(null)}>Close</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

type SpeechRecognition = {
  lang: string;
  start: () => void;
  stop?: () => void;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onend: (() => void) | null;
};
type SpeechRecognitionEvent = {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
};
