"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { MarkdownView } from "@/components/niko/MarkdownView";
import { detectNekoIntent, mediaKindForIntent } from "@/lib/niko/intent";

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
  jobId?: string;
  mediaKind?: "image" | "video";
  jobStatus?: string;
  jobError?: string;
  progress?: number;
  progressKnown?: boolean;
};
type MediaJob = {
  id: string;
  kind?: "image" | "video";
  status: string;
  progress?: number;
  progressKnown?: boolean;
  error?: string | null;
  asset?: Asset | null;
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
type Project = { id: string; name: string; instructions?: string; chats?: Array<{ id: string; title: string }> };
type Plugins = { webSearch: boolean; images: boolean; video: boolean; voice: boolean; uploads: boolean };
type SourceHit = { title: string; url: string; snippet: string };
type AuthMode = "signin" | "signup" | "forgot";
type Features = { voiceEnabled: boolean; uploadsEnabled: boolean; ttsEnabled: boolean };
type View = "chat" | "library" | "projects" | "settings" | "profile" | "search" | "explore" | "plugins" | "help";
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

export function NicoApp() {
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
  const [mediaBusy, setMediaBusy] = useState(false);
  const [retryPayload, setRetryPayload] = useState<Record<string, unknown> | null>(null);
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
  const [signedIn, setSignedIn] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>("signin");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authName, setAuthName] = useState("");
  const [authDob, setAuthDob] = useState("");
  const [authConsent, setAuthConsent] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [googleClientId, setGoogleClientId] = useState<string | null>(null);
  const [language, setLanguage] = useState("auto");
  const [plugins, setPlugins] = useState<Plugins>({ webSearch: true, images: true, video: true, voice: true, uploads: true });
  const [webSearch, setWebSearch] = useState(false);
  const [sources, setSources] = useState<SourceHit[]>([]);
  const [searchHits, setSearchHits] = useState<Array<ChatItem | Project | Asset>>([]);
  const [shareEnabled, setShareEnabled] = useState(false);
  const [profileMenu, setProfileMenu] = useState(false);
  const googleBtnRef = useRef<HTMLDivElement>(null);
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
        const bootRes = await fetch("/api/niko/bootstrap", { cache: "no-store" });
        const bootJson = await bootRes.json().catch(() => ({}));
        if (bootRes.status === 401) {
          setSignedIn(false);
          setCsrf(bootJson.csrfToken || "");
          setReady(true);
          return;
        }
        if (!bootRes.ok || bootJson.ok === false) {
          throw new Error(bootJson.error || "Nico AI could not connect. Please retry.");
        }
        const data = bootJson;
        setSignedIn(true);
        setCsrf(data.csrfToken);
        setIsAdmin(data.isAdmin === true);
        setProviders(data.providers || {});
        setProfile(data.profile || { displayName: "Guest" });
        setLanguage(data.preferences?.language || "auto");
        setPlugins(data.preferences?.plugins || { webSearch: true, images: true, video: true, voice: true, uploads: true });
        if (data.preferences?.theme) setTheme(data.preferences.theme);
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
          setProjects(data.projects || []);
          setCustomInstructions(data.preferences?.customInstructions || "");
          setPreferredModel(data.preferences?.preferredModel || data.settings?.chatModel || "");
          const savedChatId = localStorage.getItem("nico-chat-id");
          if (savedChatId) {
            void openChat(savedChatId).catch(() => localStorage.removeItem("nico-chat-id"));
          }
        }
        setError("");
        setReady(true);
        return;
      } catch (err) {
        lastError = err instanceof Error ? err : new Error("Nico AI could not connect. Retrying…");
        await new Promise((resolve) => setTimeout(resolve, 800 * (attempt + 1)));
      }
    }
    throw lastError || new Error("Nico AI could not connect. Please retry.");
  }

  useEffect(() => {
    const saved = (localStorage.getItem("nico-theme") as Theme | null) || "system";
    setTheme(saved);
    fetch("/api/public-config")
      .then((res) => res.json())
      .then((data) => setGoogleClientId(data.googleClientId || null))
      .catch(() => setGoogleClientId(null));
    bootstrap().catch((err) => setError(err.message || "Nico AI could not connect. Please retry."));
    const recheck = () => {
      bootstrap(true).catch(() => setError("Nico AI could not connect. Please retry."));
    };
    window.addEventListener("focus", recheck);
    const timer = window.setInterval(recheck, 8000);
    return () => {
      window.removeEventListener("focus", recheck);
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    localStorage.setItem("nico-theme", theme);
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
    localStorage.setItem("nico-chat-id", id);
    setShareEnabled(data.chat.shareEnabled === true);
    const loaded = (data.chat.messages || []) as Message[];
    setMessages(loaded);
    setView("chat");
    setSidebarOpen(false);
    await refreshAssets();
    for (const message of loaded) {
      if (message.role === "assistant" && message.jobId && !(message.attachments || []).length) {
        void watchJob(message.jobId, message.mediaKind || (/video/i.test(message.content) ? "video" : "image")).catch((err) =>
          setError(err instanceof Error ? err.message : "Generation failed.")
        );
      }
    }
  }

  function newChat(attach?: Asset) {
    abortRef.current?.abort();
    setChatId(null);
    localStorage.removeItem("nico-chat-id");
    setShareEnabled(false);
    setMessages([]);
    setMediaBusy(false);
    setRetryPayload(null);
    setPendingAssets(attach ? [attach] : []);
    setDraft("");
    setEditingId(null);
    setView("chat");
    setSidebarOpen(false);
  }

  async function shrinkImageFile(file: File) {
    if (!file.type.startsWith("image/") || typeof createImageBitmap !== "function") return file;
    const bitmap = await createImageBitmap(file);
    const maxEdge = 1600;
    const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size < 1_500_000) {
      bitmap.close();
      return file;
    }
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) {
      bitmap.close();
      return file;
    }
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.86));
    if (!blob) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
  }

  async function uploadFiles(files: FileList | File[]) {
    const list = Array.from(files);
    if (!list.length) return;
    setBusy(true);
    setError("");
    try {
      const uploaded: Asset[] = [];
      for (const file of list) {
        const prepared = file.type.startsWith("image/") ? await shrinkImageFile(file) : file;
        const form = new FormData();
        form.set("file", prepared);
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

  async function watchJob(jobId: string, kind: "image" | "video") {
    setMediaBusy(true);
    const started = Date.now();
    try {
      while (Date.now() - started < 8 * 60_000) {
        const data = await readJson(await fetch(`/api/niko/jobs/${jobId}`, { cache: "no-store" }));
        const job = data.job as MediaJob & { type?: string };
        const jobKind: "image" | "video" =
          job.type === "video-generate" || job.type === "image-to-video" || job.type === "image-animate" || job.type === "video-edit"
            ? "video"
            : kind;
        kind = jobKind;
        setMessages((current) =>
          current.map((message) =>
            message.jobId === jobId
              ? {
                  ...message,
                  mediaKind: kind,
                  jobStatus: job.status,
                  progress: job.progress,
                  progressKnown: job.progressKnown === true,
                  jobError: job.status === "failed" ? job.error || "Generation failed." : "",
                  content:
                    job.status === "succeeded"
                      ? kind === "video"
                        ? "Your video is ready"
                        : "Your picture is ready"
                      : job.status === "failed"
                        ? job.error || "Generation failed."
                        : kind === "video"
                          ? "Your video is being created"
                          : "Your picture is being created",
                  attachments: job.asset ? [job.asset.id] : message.attachments,
                }
              : message
          )
        );
        if (job.asset) {
          setAssets((current) => [job.asset!, ...current.filter((asset) => asset.id !== job.asset!.id)]);
        }
        if (job.status === "succeeded") {
          await refreshAssets();
          return job;
        }
        if (job.status === "failed") {
          throw new Error(job.error || "Generation failed.");
        }
        await new Promise((resolve) => setTimeout(resolve, 1500));
      }
      throw new Error("This is taking too long. Please try again.");
    } finally {
      setMediaBusy(false);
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
    let mediaJob: { id: string; kind: "image" | "video" } | null = null;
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
          const json = JSON.parse(raw) as {
            token?: string;
            chatId?: string;
            asset?: Asset;
            sources?: SourceHit[];
            job?: { id: string; kind: "image" | "video"; status: string };
            messageId?: string;
          };
          if (json.chatId) {
            nextChatId = json.chatId;
            localStorage.setItem("nico-chat-id", json.chatId);
          }
          if (json.sources) setSources(json.sources);
          if (json.job) mediaJob = { id: json.job.id, kind: json.job.kind };
          if (json.asset) {
            generated.push(json.asset);
            setAssets((current) => [json.asset!, ...current.filter((asset) => asset.id !== json.asset!.id)]);
          }
          if (json.token) assistant += json.token;
          if (json.token || json.asset || json.job) {
            const snapshot = assistant;
            const snapshotAssets = generated.map((asset) => asset.id);
            setMessages((current) => {
              const copy = [...current];
              copy[copy.length - 1] = {
                role: "assistant",
                id: json.messageId || copy[copy.length - 1]?.id,
                content: snapshot,
                attachments: snapshotAssets,
                jobId: json.job?.id || copy[copy.length - 1]?.jobId,
                mediaKind: json.job?.kind || copy[copy.length - 1]?.mediaKind,
                jobStatus: json.job?.status || copy[copy.length - 1]?.jobStatus,
              };
              return copy;
            });
          }
        }
      }
    }
    setChatId(nextChatId);
    if (mediaJob) {
      await watchJob(mediaJob.id, mediaJob.kind);
    }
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
    if ((!userText && pendingAssets.length === 0) || busy || mediaBusy) return;
    if (!csrf) {
      setError("Nico AI is still connecting. Please wait a moment and try again.");
      return;
    }
    const outgoing = pendingAssets;
    const mediaKind = mediaKindForIntent(
      detectNekoIntent(
        userText,
        outgoing.map((asset) => ({ id: asset.id, kind: asset.kind }))
      )
    );
    setBusy(true);
    setError("");
    setDraft("");
    setRetryPayload(null);
    if (editingId) {
      setMessages((current) => {
        const index = current.findIndex((message) => message.id === editingId);
        const kept = index >= 0 ? current.slice(0, index) : current;
        return [
          ...kept,
          { id: editingId, role: "user", content: userText, attachments: outgoing.map((asset) => asset.id) },
          {
            role: "assistant",
            content: mediaKind === "video" ? "Your video is being created" : mediaKind === "image" ? "Your picture is being created" : "",
            mediaKind: mediaKind || undefined,
            jobStatus: mediaKind ? "queued" : undefined,
          },
        ];
      });
    } else {
      setMessages((current) => [
        ...current,
        { role: "user", content: userText, attachments: outgoing.map((asset) => asset.id) },
        {
          role: "assistant",
          content: mediaKind === "video" ? "Your video is being created" : mediaKind === "image" ? "Your picture is being created" : "",
          mediaKind: mediaKind || undefined,
          jobStatus: mediaKind ? "queued" : undefined,
        },
      ]);
    }
    const payload = {
      chatId,
      message: userText,
      assetIds: outgoing.map((asset) => asset.id),
      model: preferredModel,
      editMessageId: editingId || undefined,
      webSearch,
    };
    try {
      let reply = "";
      try {
        reply = await streamReply(payload);
      } catch (firstError) {
        if ((firstError as Error).name === "AbortError") throw firstError;
        if (mediaKind) throw firstError;
        await new Promise((resolve) => setTimeout(resolve, 1200));
        reply = await streamReply(payload);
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
            : message || "Nico AI chat is temporarily unavailable. Please try again in a moment."
        );
        setRetryPayload(payload);
        setMessages((current) => {
          const copy = [...current];
          const last = copy[copy.length - 1];
          if (last?.role === "assistant") {
            copy[copy.length - 1] = {
              ...last,
              content: message,
              jobStatus: "failed",
              jobError: message,
              mediaKind: last.mediaKind || mediaKind || undefined,
            };
          }
          return copy;
        });
      }
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  }

  async function retryLast() {
    const failedJob = [...messages].reverse().find((message) => message.jobId && message.jobStatus === "failed");
    if (failedJob?.jobId) {
      setBusy(true);
      setError("");
      try {
        await readJson(
          await fetch(`/api/niko/jobs/${failedJob.jobId}`, {
            method: "POST",
            headers,
          })
        );
        await watchJob(failedJob.jobId, failedJob.mediaKind || "image");
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not try again.");
      } finally {
        setBusy(false);
      }
      return;
    }
    if (!retryPayload) return;
    setDraft(String(retryPayload.message || ""));
    await sendChat(undefined, String(retryPayload.message || ""));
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
    recognition.lang = language === "ur" ? "ur-PK" : language === "hi" ? "hi-IN" : "en-US";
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
    utterance.lang = language === "ur" ? "ur-PK" : language === "hi" ? "hi-IN" : language === "roman-ur" ? "ur-PK" : "en-US";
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
      <div key={chat.id} className={`nico-chat-item ${chatId === chat.id ? "active" : ""}`}>
        {renamingId === chat.id ? (
          <form
            className="nico-rename"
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
        <div className="nico-chat-actions">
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

  async function submitAuth(event: FormEvent) {
    event.preventDefault();
    setAuthBusy(true);
    setError("");
    try {
      const boot = await fetch("/api/user/auth", { credentials: "same-origin", cache: "no-store" }).then((res) => res.json());
      const token = boot.csrfToken || csrf;
      if (authMode === "forgot") {
        const res = await fetch("/api/user/auth", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({ email: authEmail.trim(), csrfToken: token }),
        });
        const data = await res.json();
        setStatus(data.message || data.error || "If that email exists, reset instructions were sent.");
        return;
      }
      const res = await fetch("/api/user/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(
          authMode === "signup"
            ? {
                action: "register",
                displayName: authName.trim(),
                email: authEmail.trim(),
                password: authPassword,
                dateOfBirth: authDob,
                parentalConsent: authConsent,
                csrfToken: token,
                next: "/nico-ai",
              }
            : {
                action: "login",
                email: authEmail.trim(),
                password: authPassword,
                csrfToken: token,
                next: "/nico-ai",
              }
        ),
      });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error || "Could not sign in.");
      await bootstrap();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in.");
    } finally {
      setAuthBusy(false);
    }
  }

  async function logout() {
    await fetch("/api/user/auth", { method: "DELETE", credentials: "same-origin" });
    setSignedIn(false);
    setChats([]);
    setMessages([]);
    setAssets([]);
    setChatId(null);
    setProfileMenu(false);
  }

  useEffect(() => {
    if (signedIn || !googleClientId || !googleBtnRef.current) return;
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.onload = () => {
      const google = (window as unknown as { google?: { accounts: { id: { initialize: (opts: unknown) => void; renderButton: (el: HTMLElement, opts: unknown) => void } } } }).google;
      if (!google || !googleBtnRef.current) return;
      google.accounts.id.initialize({
        client_id: googleClientId,
        callback: async (response: { credential?: string }) => {
          try {
            const boot = await fetch("/api/user/auth", { credentials: "same-origin" }).then((res) => res.json());
            const res = await fetch("/api/user/auth", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              credentials: "same-origin",
              body: JSON.stringify({ action: "google", googleIdToken: response.credential, csrfToken: boot.csrfToken, next: "/nico-ai" }),
            });
            const data = await res.json();
            if (!data.ok) throw new Error(data.error || "Google sign-in failed.");
            await bootstrap();
          } catch (err) {
            setError(err instanceof Error ? err.message : "Google sign-in failed.");
          }
        },
      });
      google.accounts.id.renderButton(googleBtnRef.current, { theme: "outline", size: "large", width: 320 });
    };
    document.body.appendChild(script);
    return () => {
      script.remove();
    };
  }, [signedIn, googleClientId]);

  if (!ready) {
    return (
      <div className="nico-auth">
        <div className="nico-auth-card">
          <h1>Nico AI</h1>
          <p>Loading…</p>
        </div>
      </div>
    );
  }

  if (!signedIn) {
    return (
      <div className="nico-auth" data-theme={appearance}>
        <form className="nico-auth-card" onSubmit={submitAuth}>
          <div className="nico-logo">
            <span className="nico-mark">Ni</span>
            <div>
              <h1>Nico AI</h1>
              <p>Sign in to keep your chats and files private.</p>
            </div>
          </div>
          {authMode === "signup" ? (
            <input value={authName} onChange={(event) => setAuthName(event.target.value)} placeholder="Display name" required />
          ) : null}
          <input type="email" value={authEmail} onChange={(event) => setAuthEmail(event.target.value)} placeholder="Email" required />
          {authMode !== "forgot" ? (
            <input type="password" value={authPassword} onChange={(event) => setAuthPassword(event.target.value)} placeholder="Password" required />
          ) : null}
          {authMode === "signup" ? (
            <>
              <input type="date" value={authDob} onChange={(event) => setAuthDob(event.target.value)} required />
              <label>
                <input type="checkbox" checked={authConsent} onChange={(event) => setAuthConsent(event.target.checked)} required /> A parent or guardian agrees to this account.
              </label>
            </>
          ) : null}
          {error ? <p className="nico-error">{error}</p> : null}
          {status ? <p>{status}</p> : null}
          <button className="nico-auth-primary" type="submit" disabled={authBusy}>
            {authBusy ? "Please wait…" : authMode === "signup" ? "Create account" : authMode === "forgot" ? "Send reset link" : "Sign in"}
          </button>
          {googleClientId ? <div ref={googleBtnRef} /> : <p>Google sign-in needs a Google Client ID on the server.</p>}
          <div className="nico-auth-links">
            <button type="button" onClick={() => setAuthMode(authMode === "signup" ? "signin" : "signup")}>
              {authMode === "signup" ? "Have an account? Sign in" : "Sign up"}
            </button>
            <button type="button" onClick={() => setAuthMode("forgot")}>Forgot password</button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div
      className={`nico-shell ${collapsed ? "collapsed" : ""} ${dragging ? "nico-drop" : ""}`}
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
      <aside className={`nico-sidebar ${sidebarOpen ? "open" : ""}`}>
        <div className="nico-brand">
          <div className="nico-logo">
            <span className="nico-mark">Ni</span>
            <div>
              <strong>Nico AI</strong>
              <small>What can I help with?</small>
            </div>
          </div>
          <button className="nico-icon-btn nico-hide-collapsed" type="button" onClick={() => setCollapsed((value) => !value)}>
            ⟨
          </button>
        </div>
        <button className="nico-btn nico-btn-primary" type="button" onClick={() => newChat()}>
          New chat
        </button>
        <nav className="nico-nav">
          <button type="button" className={view === "search" ? "active" : ""} onClick={() => { setView("search"); setSidebarOpen(false); }}>
            Search
          </button>
          <button type="button" className={view === "library" ? "active" : ""} onClick={() => { setView("library"); setSidebarOpen(false); refreshAssets().catch((err) => setError(err.message)); }}>
            Library
          </button>
          <button type="button" className={view === "explore" ? "active" : ""} onClick={() => { setView("explore"); setSidebarOpen(false); }}>
            Explore
          </button>
          <button type="button" className={view === "plugins" ? "active" : ""} onClick={() => { setView("plugins"); setSidebarOpen(false); }}>
            Plugins
          </button>
          <button type="button" className={view === "projects" ? "active" : ""} onClick={() => { setView("projects"); setSidebarOpen(false); refreshProjects().catch((err) => setError(err.message)); }}>
            Projects
          </button>
        </nav>
        <div className="nico-history">
          <h3 className="nico-hide-collapsed">Recents</h3>
          {chats.length === 0 && !showArchived ? <p className="nico-muted nico-hide-collapsed">No chats yet.</p> : null}
          {grouped.pinned.length ? (
            <section className="nico-group">
              <h3>Pinned Chats</h3>
              {grouped.pinned.map(renderChatButton)}
            </section>
          ) : null}
          {grouped.groups.map((group) =>
            group.chats.length ? (
              <section key={group.label} className="nico-group">
                <h3>{group.label}</h3>
                {group.chats.map(renderChatButton)}
              </section>
            ) : null
          )}
        </div>
        {profileMenu ? (
          <div className="nico-profile-menu">
            <button type="button" onClick={() => { setView("settings"); setProfileMenu(false); setSidebarOpen(false); }}>Settings</button>
            <button type="button" onClick={() => { setTheme(theme === "dark" ? "light" : "dark"); setProfileMenu(false); }}>Theme</button>
            <button type="button" onClick={() => { setView("settings"); setProfileMenu(false); }}>Language</button>
            <button type="button" onClick={() => { setView("help"); setProfileMenu(false); setSidebarOpen(false); }}>Help</button>
            {isAdmin ? <a className="nico-btn" href="/nico-ai/admin">Admin</a> : null}
            <button type="button" onClick={() => logout()}>Log out</button>
          </div>
        ) : null}
        <button className="nico-profile" type="button" aria-label="Profile menu" onClick={() => setProfileMenu((open) => !open)}>
          <span className="nico-mark">{(profile.displayName || "U").slice(0, 1)}</span>
          <span>
            <strong>{profile.displayName || "Account"}</strong>
            <small>{profile.email}</small>
          </span>
        </button>
      </aside>

      <main className="nico-main">
        <header className="nico-top">
          <button className="nico-menu" type="button" onClick={() => setSidebarOpen((open) => !open)} aria-label="Menu">
            ☰
          </button>
          <h1>Nico AI</h1>
          <div>
            {collapsed ? (
              <button className="nico-btn" type="button" onClick={() => setCollapsed(false)}>
                Show sidebar
              </button>
            ) : null}
            {chatId ? (
              <button
                className="nico-btn"
                type="button"
                onClick={() =>
                  updateChat(chatId, { shareEnabled: !shareEnabled })
                    .then(async () => {
                      const data = await readJson(await fetch(`/api/niko/chats/${chatId}`, { cache: "no-store" }));
                      setShareEnabled(data.chat.shareEnabled === true);
                      if (data.chat.sharePath) {
                        await navigator.clipboard.writeText(`${window.location.origin}${data.chat.sharePath}`);
                        setStatus("Public read-only link copied. Use Turn off sharing to disable it.");
                      } else {
                        setStatus("Sharing is off. The public link no longer works.");
                      }
                    })
                    .catch((err) => setError(err.message))
                }
              >
                {shareEnabled ? "Turn off sharing" : "Share"}
              </button>
            ) : null}
            <a className="nico-btn" href="/">
              Hassaan FunLab
            </a>
          </div>
        </header>

        {error ? (
          <div className="nico-banner nico-error" role="alert">
            <span>{error}</span>
            <button type="button" onClick={() => setError("")}>Dismiss</button>
            <button type="button" onClick={() => (retryPayload || messages.some((message) => message.jobStatus === "failed") ? retryLast() : bootstrap().catch((err) => setError(err.message)))}>
              Try again
            </button>
          </div>
        ) : null}
        {status ? <div className="nico-banner">{status}</div> : null}

        {view === "chat" ? (
          <section className="nico-chat">
            {showWelcome ? (
              <div className="nico-welcome">
                <h2>What can I help with?</h2>
                {setupMessage ? <p className="nico-setup">{setupMessage}</p> : null}
              </div>
            ) : (
              <div
                className="nico-thread"
                ref={threadRef}
                onScroll={(event) => {
                  const node = event.currentTarget;
                  setShowJump(node.scrollHeight - node.scrollTop - node.clientHeight > 120);
                }}
              >
                {messages.map((message, index) => (
                  <article key={message.id || index} className={`nico-bubble ${message.role}`}>
                    <div className="nico-bubble-body">
                      {message.attachments?.length ? (
                        <div className="nico-thumbs">
                          {message.attachments.map((id) => {
                            const asset = assetMap[id];
                            if (!asset) return null;
                            return (
                              <button key={id} type="button" className="nico-thumb" onClick={() => setPreviewAsset(asset)}>
                                {renderAsset(asset, true)}
                              </button>
                            );
                          })}
                        </div>
                      ) : null}
                      {message.role === "assistant" && (message.mediaKind || message.jobId) ? (
                        <div className="nico-media-job">
                          <p className="nico-media-status">
                            {message.jobStatus === "failed"
                              ? message.jobError || message.content || "Generation failed."
                              : message.content ||
                                (message.mediaKind === "video" ? "Your video is being created" : "Your picture is being created")}
                          </p>
                          <div className={`nico-media-box ${message.mediaKind === "video" ? "video" : "image"} ${message.jobStatus === "succeeded" ? "ready" : ""}`}>
                            {message.jobStatus === "succeeded" && message.attachments?.[0] && assetMap[message.attachments[0]] ? (
                              renderAsset(assetMap[message.attachments[0]])
                            ) : message.jobStatus === "failed" ? (
                              <span>Could not finish</span>
                            ) : (
                              <span className="nico-media-pulse" />
                            )}
                          </div>
                          {message.mediaKind === "video" && message.jobStatus !== "succeeded" && message.jobStatus !== "failed" ? (
                            <div className="nico-media-progress">
                              {message.progressKnown && typeof message.progress === "number" ? `${message.progress}%` : "Working…"}
                            </div>
                          ) : null}
                          {message.jobStatus === "succeeded" && message.attachments?.[0] && assetMap[message.attachments[0]] ? (
                            <a className="nico-btn" href={assetMap[message.attachments[0]].downloadUrl}>
                              Download
                            </a>
                          ) : null}
                          {message.jobStatus === "failed" ? (
                            <button className="nico-btn nico-btn-primary" type="button" onClick={() => retryLast()} disabled={busy}>
                              Try again
                            </button>
                          ) : null}
                        </div>
                      ) : message.role === "assistant" ? (
                        <MarkdownView text={message.content || (busy ? "…" : "")} />
                      ) : (
                        <p>{message.content}</p>
                      )}
                    </div>
                    <div className="nico-message-actions">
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
                {sources.length ? (
                  <div className="nico-sources">
                    <strong>Sources</strong>
                    {sources.map((source) => (
                      <a key={source.url} href={source.url} target="_blank" rel="noreferrer">
                        {source.title}
                      </a>
                    ))}
                  </div>
                ) : null}
                <div ref={bottomRef} />
              </div>
            )}

            {showJump ? (
              <button className="nico-scroll-bottom" type="button" onClick={() => bottomRef.current?.scrollIntoView({ behavior: "smooth" })}>
                ↓
              </button>
            ) : null}

            <div className="nico-composer-wrap">
              <form className="nico-composer" onSubmit={sendChat}>
                {plusOpen ? (
                  <div className="nico-plus-menu">
                    <button type="button" onClick={() => photoRef.current?.click()}>Upload Photos</button>
                    <button type="button" onClick={() => videoRef.current?.click()}>Upload Videos</button>
                    <button type="button" onClick={() => fileRef.current?.click()}>Upload Files</button>
                    <button type="button" onClick={() => { setLibraryOpen(true); setPlusOpen(false); refreshAssets().catch((err) => setError(err.message)); }}>Choose from Library</button>
                    <button type="button" onClick={() => cameraRef.current?.click()}>Camera</button>
                    <button type="button" onClick={() => docRef.current?.click()}>Upload Documents</button>
                  </div>
                ) : null}
                {pendingAssets.length ? (
                  <div className="nico-attach-preview">
                    {pendingAssets.map((asset) => (
                      <div key={asset.id} className="nico-thumb">
                        {renderAsset(asset, true)}
                        <button
                          type="button"
                          className="nico-remove"
                          onClick={() => setPendingAssets((current) => current.filter((item) => item.id !== asset.id))}
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                ) : null}
                {editingId ? <p className="nico-muted">Editing a previous message</p> : null}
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
                  placeholder="Message Nico AI"
                  rows={1}
                />
                <div className="nico-composer-bar">
                  <div className="nico-composer-left">
                    {features.uploadsEnabled && plugins.uploads ? (
                      <button className="nico-icon-btn" type="button" onClick={() => setPlusOpen((open) => !open)} aria-label="Add attachment">
                        +
                      </button>
                    ) : null}
                    {plugins.webSearch ? (
                      <button className="nico-btn" type="button" onClick={() => setWebSearch((value) => !value)}>
                        {webSearch ? "Search on" : "Search"}
                      </button>
                    ) : null}
                  </div>
                  <div className="nico-composer-right">
                    {features.voiceEnabled && plugins.voice ? (
                      <button className="nico-icon-btn" type="button" onClick={() => startVoice(false)} aria-label="Microphone">
                        {listening && !voiceChat ? "●" : "🎤"}
                      </button>
                    ) : null}
                    {features.voiceEnabled && plugins.voice ? (
                      <button className="nico-icon-btn" type="button" onClick={toggleVoiceChat} aria-label="Voice conversation">
                        {voiceChat ? "◉" : "◎"}
                      </button>
                    ) : null}
                    {busy ? (
                      <button className="nico-send" type="button" onClick={stopGenerating} aria-label="Stop generating">
                        ■
                      </button>
                    ) : (
                      <button className="nico-send" type="submit" aria-label="Send" disabled={!ready}>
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
          <section className={libraryOpen ? "nico-overlay" : "nico-panel"}>
            <div className={libraryOpen ? "nico-preview-media" : undefined}>
              <h2>Library</h2>
              <div className="nico-library-toolbar">
                {LIBRARY_FILTERS.map(([id, label]) => (
                  <button key={id} type="button" className={libraryFilter === id ? "active" : ""} onClick={() => setLibraryFilter(id)}>
                    {label}
                  </button>
                ))}
                {libraryOpen ? <button type="button" onClick={() => setLibraryOpen(false)}>Close</button> : null}
              </div>
              <div className="nico-library-grid">
                {visibleLibrary.length === 0 ? <p>No files in this category yet.</p> : null}
                {visibleLibrary.map((asset) => (
                  <article key={asset.id} className="nico-library-card">
                    <button type="button" onClick={() => setPreviewAsset(asset)}>
                      {renderAsset(asset, true)}
                    </button>
                    <strong>{asset.filename}</strong>
                    <div className="nico-card-actions">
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
          <section className="nico-panel">
            <h2>Projects</h2>
            <button
              className="nico-btn nico-btn-primary"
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
              <article key={project.id} className="nico-library-card">
                <strong>{project.name}</strong>
                {project.instructions ? <p className="nico-muted">{project.instructions}</p> : null}
                {(project.chats || []).map((chat) => (
                  <button key={chat.id} type="button" onClick={() => openChat(chat.id)}>
                    {chat.title}
                  </button>
                ))}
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
                <button
                  type="button"
                  onClick={() => {
                    const instructions = window.prompt("Project instructions", project.instructions || "");
                    if (instructions == null) return;
                    fetch("/api/niko/projects", {
                      method: "POST",
                      headers,
                      body: JSON.stringify({ projectId: project.id, instructions }),
                    })
                      .then(readJson)
                      .then(() => refreshProjects())
                      .catch((err) => setError(err.message));
                  }}
                >
                  Edit instructions
                </button>
              </article>
            ))}
          </section>
        ) : null}

        {view === "search" ? (
          <section className="nico-panel">
            <h2>Search</h2>
            <input
              value={query}
              onChange={(event) => {
                const value = event.target.value;
                setQuery(value);
                Promise.all([
                  fetch(`/api/niko/chats?q=${encodeURIComponent(value)}`).then(readJson),
                  fetch("/api/niko/projects").then(readJson),
                  fetch("/api/niko/assets").then(readJson),
                ])
                  .then(([chatData, projectData, assetData]) => {
                    const q = value.trim().toLowerCase();
                    setSearchHits([
                      ...(chatData.chats || []),
                      ...(projectData.projects || []).filter((project: Project) => !q || project.name.toLowerCase().includes(q)),
                      ...(assetData.assets || []).filter((asset: Asset) => !q || asset.filename.toLowerCase().includes(q)),
                    ]);
                  })
                  .catch((err) => setError(err.message));
              }}
              placeholder="Search chats, projects, and files"
            />
            {searchHits.length === 0 ? <p>No matches yet.</p> : null}
            {searchHits.map((hit) =>
              "title" in hit ? (
                <button key={hit.id} type="button" className="nico-btn" onClick={() => openChat(hit.id)}>
                  Chat: {hit.title}
                </button>
              ) : "name" in hit ? (
                <button key={hit.id} type="button" className="nico-btn" onClick={() => setView("projects")}>
                  Project: {hit.name}
                </button>
              ) : (
                <button key={hit.id} type="button" className="nico-btn" onClick={() => setPreviewAsset(hit)}>
                  File: {hit.filename}
                </button>
              )
            )}
          </section>
        ) : null}

        {view === "explore" ? (
          <section className="nico-panel">
            <h2>Explore</h2>
            <div className="nico-explore-grid">
              {[
                ["Explain simply", "Explain this topic simply, with one example."],
                ["Study helper", "Help me study this topic with a short quiz."],
                ["Write a story", "Write a short friendly story about a curious inventor."],
                ["Create a picture", "Create a picture of a beautiful house"],
                ["Plan a project", "Help me plan a small science project."],
                ["Urdu practice", "Mujhe photosynthesis Roman Urdu mein samjhao."],
              ].map(([title, prompt]) => (
                <button
                  key={title}
                  type="button"
                  className="nico-library-card"
                  onClick={() => {
                    setView("chat");
                    setDraft(prompt);
                  }}
                >
                  <strong>{title}</strong>
                  <span>{prompt}</span>
                </button>
              ))}
            </div>
          </section>
        ) : null}

        {view === "plugins" ? (
          <section className="nico-panel">
            <h2>Plugins</h2>
            <div className="nico-plugin-list">
              {(
                [
                  ["webSearch", "Web search"],
                  ["images", "Image generation and editing"],
                  ["video", "Video generation"],
                  ["voice", "Voice input and read aloud"],
                  ["uploads", "File uploads"],
                ] as Array<[keyof Plugins, string]>
              ).map(([key, label]) => (
                <label key={key}>
                  <input
                    type="checkbox"
                    checked={plugins[key]}
                    onChange={(event) => {
                      const next = { ...plugins, [key]: event.target.checked };
                      setPlugins(next);
                      fetch("/api/niko/preferences", {
                        method: "PATCH",
                        headers,
                        body: JSON.stringify({ plugins: next }),
                      })
                        .then(readJson)
                        .catch((err) => setError(err.message));
                    }}
                  />
                  {label}
                </label>
              ))}
            </div>
          </section>
        ) : null}

        {view === "help" ? (
          <section className="nico-panel">
            <h2>Help</h2>
            <p>Nico AI answers in your language, including Urdu, Hindi, and Roman Urdu.</p>
            <p>Use New chat to start, Search to find old work, and Library for files.</p>
            <p>Turn tools on or off in Plugins. Share creates a public read-only link that you can disable later.</p>
            <p>Provider limits still apply. Nico AI will say when a service is unavailable.</p>
          </section>
        ) : null}

        {view === "settings" ? (
          <section className="nico-panel">
            <h2>Settings</h2>
            <label>
              Language
              <select value={language} onChange={(event) => setLanguage(event.target.value)}>
                <option value="auto">Match my language</option>
                <option value="en">English</option>
                <option value="ur">Urdu</option>
                <option value="hi">Hindi</option>
                <option value="roman-ur">Roman Urdu</option>
              </select>
            </label>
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
              className="nico-btn nico-btn-primary"
              onClick={async () => {
                try {
                  await readJson(
                    await fetch("/api/niko/preferences", {
                      method: "PATCH",
                      headers,
                      body: JSON.stringify({ customInstructions, preferredModel, language, theme, plugins }),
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
            <p>Nico AI uses the connected providers. Provider limits still apply.</p>
            {providers.image?.setupMessage ? <p>{providers.image.setupMessage}</p> : null}
          </section>
        ) : null}

        {view === "profile" ? (
          <section className="nico-panel">
            <h2>User Profile</h2>
            <p>{profile.displayName || "Guest"}</p>
            <p className="nico-muted">{profile.signedIn ? profile.email : "Your chats and library stay private in this browser workspace."}</p>
            {profile.signedIn ? null : <a className="nico-btn nico-btn-primary" href="/login">Sign in</a>}
            <a className="nico-btn" href="/">Back to Hassaan FunLab</a>
          </section>
        ) : null}
      </main>

      {previewAsset ? (
        <div className="nico-overlay" onClick={() => setPreviewAsset(null)}>
          <div className="nico-preview-media" onClick={(event) => event.stopPropagation()}>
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
