"use client";

import { useEffect, useState } from "react";

type AdminPayload = {
  csrfToken?: string;
  settings: {
    unlimitedMode: boolean;
    chatProvider: string;
    imageProvider: string;
    videoProvider: string;
    chatModel: string;
    imageModel: string;
    videoModel: string;
    nicoEnabled: boolean;
    chatEnabled: boolean;
    imageEnabled: boolean;
    videoEnabled: boolean;
    chatBaseUrl: string;
    imageBaseUrl: string;
    videoBaseUrl: string;
    guestDailyChatLimit: number;
    guestDailyImageLimit: number;
    guestDailyVideoLimit: number;
    systemInstructions: string;
    voiceEnabled: boolean;
    uploadsEnabled: boolean;
    ttsEnabled: boolean;
  };
  providers: {
    nicoEnabled?: boolean;
    chat: { configured: boolean; enabled?: boolean; disabledByAdmin?: boolean; source?: string; adapter?: string };
    image: { configured: boolean; enabled?: boolean; disabledByAdmin?: boolean; source?: string; adapter?: string };
    video: { configured: boolean; enabled?: boolean; disabledByAdmin?: boolean; source?: string; adapter?: string };
    storage: { mode: string };
  };
  keys: {
    chat: boolean;
    image: boolean;
    video: boolean;
    chatSaved?: boolean;
    imageSaved?: boolean;
    videoSaved?: boolean;
    note: string;
  };
  stats: { workspaces: number; chats: number; assets: number; jobs: number; storageBytes: number; ffmpeg: boolean };
  users: Array<{ id: string; email: string; displayName: string; role: string }>;
  usage: Array<{ day: string; kind: string; count: number }>;
};

export function NikoAdmin() {
  const [csrf, setCsrf] = useState("");
  const [data, setData] = useState<AdminPayload | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [chatApiKey, setChatApiKey] = useState("");
  const [imageApiKey, setImageApiKey] = useState("");
  const [videoApiKey, setVideoApiKey] = useState("");
  const [testing, setTesting] = useState("");

  async function load() {
    const boot = await fetch("/api/niko/bootstrap", { cache: "no-store" }).then((res) => res.json());
    setCsrf(boot.csrfToken || "");
    const res = await fetch("/api/niko/admin", { cache: "no-store", credentials: "same-origin" });
    const json = await res.json();
    if (res.status === 403 || res.status === 401) {
      window.location.replace("/neko-ai");
      return;
    }
    if (!res.ok || json.ok === false) throw new Error(json.error || "Admin access required.");
    setData(json);
  }

  useEffect(() => {
    load().catch((err) => setError(err.message));
    const recheck = () => {
      fetch("/api/user/auth", { cache: "no-store", credentials: "same-origin" })
        .then((res) => res.json())
        .then((auth) => {
          if (!auth?.user?.isAdmin) window.location.replace("/neko-ai");
        })
        .catch(() => window.location.replace("/neko-ai"));
    };
    const timer = window.setInterval(recheck, 8000);
    window.addEventListener("focus", recheck);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", recheck);
    };
  }, []);

  async function save(patch: Record<string, unknown>) {
    setError("");
    const res = await fetch("/api/niko/admin", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "x-csrf-token": csrf },
      body: JSON.stringify(patch),
    });
    const json = await res.json();
    if (!res.ok || json.ok === false) {
      setError(json.error || "Could not save admin settings.");
      return;
    }
    setNotice(json.notice || "Saved.");
    setChatApiKey("");
    setImageApiKey("");
    setVideoApiKey("");
    await load();
  }

  async function testConnection(kind: "chat" | "image" | "video") {
    setError("");
    setNotice("");
    setTesting(kind);
    try {
      const res = await fetch("/api/niko/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-csrf-token": csrf },
        body: JSON.stringify({ action: "test", kind }),
      });
      const json = await res.json();
      if (!res.ok || json.ok === false) throw new Error(json.error || "Connection test failed.");
      setNotice(json.detail || `${kind} connection succeeded.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Connection test failed.");
    } finally {
      setTesting("");
    }
  }

  function statusLabel(kind: "chat" | "image" | "video") {
    const provider = data?.providers[kind];
    if (data?.settings.nicoEnabled === false || provider?.disabledByAdmin || provider?.enabled === false) {
      return "Disconnected · turned off by administrator";
    }
    if (provider?.configured) {
      return `Connected · ${provider.source === "free" ? "free fallback" : provider.source || "server"}`;
    }
    return "Disconnected · provider unavailable";
  }

  if (error && !data) {
    return (
      <main className="niko-admin">
        <h1>Neko AI Admin</h1>
        <p>{error}</p>
        <a href="/neko-ai">Back to Neko AI</a>
      </main>
    );
  }

  if (!data) {
    return (
      <main className="niko-admin">
        <p>Loading admin controls…</p>
      </main>
    );
  }

  return (
    <main className="niko-admin">
      <header>
        <h1>Neko AI Admin</h1>
        <a href="/neko-ai">Back to Neko AI</a>
      </header>
      {error ? <p className="niko-error">{error}</p> : null}
      {notice ? <p>{notice}</p> : null}

      <section>
        <h2>AI Provider Settings</h2>
        <p>
          Neko AI is {data.settings.nicoEnabled ? "ON" : "OFF"}. Visitors can chat only while it is ON
          and a provider is available.
        </p>
        <button type="button" onClick={() => save({ nicoEnabled: !data.settings.nicoEnabled })}>
          {data.settings.nicoEnabled ? "Turn Neko AI OFF" : "Turn Neko AI ON"}
        </button>
        <p>{data.keys.note}</p>
        <p>Visitors never enter API keys. Leave a key field blank to keep the saved key, or use the free fallback.</p>
        <p>For more reliable image editing and video, paste a free Hugging Face token in the video key field. Get one at https://huggingface.co/settings/tokens</p>
        <ul>
          <li>Chat: {statusLabel("chat")}</li>
          <li>Image: {statusLabel("image")}</li>
          <li>Video: {statusLabel("video")}</li>
          <li>Storage: {data.providers.storage.mode}</li>
          <li>FFmpeg: {data.stats.ffmpeg ? "available" : "missing"}</li>
        </ul>

        <h3>Chat API configuration</h3>
        <p>{statusLabel("chat")}</p>
        <button type="button" onClick={() => save({ chatEnabled: !data.settings.chatEnabled })}>
          Chat: {data.settings.chatEnabled ? "enabled" : "disabled"}
        </button>
        <label>
          Chat base URL
          <input
            defaultValue={data.settings.chatBaseUrl}
            placeholder="https://api.openai.com/v1"
            onBlur={(event) => save({ chatBaseUrl: event.target.value })}
          />
        </label>
        <label>
          Chat model
          <input
            defaultValue={data.settings.chatModel}
            onBlur={(event) => save({ chatModel: event.target.value })}
          />
        </label>
        <label>
          Chat API key {data.keys.chatSaved ? "(saved)" : "(optional)"}
          <input
            type="password"
            autoComplete="off"
            value={chatApiKey}
            onChange={(event) => setChatApiKey(event.target.value)}
            placeholder={data.keys.chatSaved ? "Saved on server" : "Paste a chat API key"}
          />
        </label>
        <button type="button" onClick={() => save({ chatApiKey })} disabled={!chatApiKey.trim()}>
          Save chat key
        </button>
        <button type="button" onClick={() => save({ clearChatApiKey: true })}>
          Clear chat key
        </button>
        <button type="button" onClick={() => testConnection("chat")} disabled={testing === "chat"}>
          {testing === "chat" ? "Testing chat…" : "Test Connection"}
        </button>

        <h3>Image API configuration</h3>
        <p>{statusLabel("image")}</p>
        <button type="button" onClick={() => save({ imageEnabled: !data.settings.imageEnabled })}>
          Image tools: {data.settings.imageEnabled ? "enabled" : "disabled"}
        </button>
        <label>
          Image base URL
          <input
            defaultValue={data.settings.imageBaseUrl}
            placeholder="https://api.openai.com/v1"
            onBlur={(event) => save({ imageBaseUrl: event.target.value })}
          />
        </label>
        <label>
          Image model
          <input
            defaultValue={data.settings.imageModel}
            onBlur={(event) => save({ imageModel: event.target.value })}
          />
        </label>
        <label>
          Image API key {data.keys.imageSaved ? "(saved)" : "(optional)"}
          <input
            type="password"
            autoComplete="off"
            value={imageApiKey}
            onChange={(event) => setImageApiKey(event.target.value)}
            placeholder={data.keys.imageSaved ? "Saved on server" : "Paste an image API key"}
          />
        </label>
        <button type="button" onClick={() => save({ imageApiKey })} disabled={!imageApiKey.trim()}>
          Save image key
        </button>
        <button type="button" onClick={() => save({ clearImageApiKey: true })}>
          Clear image key
        </button>
        <button type="button" onClick={() => testConnection("image")} disabled={testing === "image"}>
          {testing === "image" ? "Testing image…" : "Test Connection"}
        </button>

        <h3>Video API configuration</h3>
        <p>{statusLabel("video")}</p>
        <button type="button" onClick={() => save({ videoEnabled: !data.settings.videoEnabled })}>
          Video tools: {data.settings.videoEnabled ? "enabled" : "disabled"}
        </button>
        <label>
          Video base URL
          <input
            defaultValue={data.settings.videoBaseUrl}
            placeholder="https://api.example.com/v1"
            onBlur={(event) => save({ videoBaseUrl: event.target.value })}
          />
        </label>
        <label>
          Video model
          <input
            defaultValue={data.settings.videoModel}
            onBlur={(event) => save({ videoModel: event.target.value })}
          />
        </label>
        <label>
          Video API key {data.keys.videoSaved ? "(saved)" : "(optional)"}
          <input
            type="password"
            autoComplete="off"
            value={videoApiKey}
            onChange={(event) => setVideoApiKey(event.target.value)}
            placeholder={data.keys.videoSaved ? "Saved on server" : "Paste a Hugging Face or video API key"}
          />
        </label>
        <button type="button" onClick={() => save({ videoApiKey })} disabled={!videoApiKey.trim()}>
          Save video key
        </button>
        <button type="button" onClick={() => save({ clearVideoApiKey: true })}>
          Clear video key
        </button>
        <button type="button" onClick={() => testConnection("video")} disabled={testing === "video"}>
          {testing === "video" ? "Testing video…" : "Test Connection"}
        </button>

        <label>
          System instructions
          <textarea
            defaultValue={data.settings.systemInstructions}
            rows={4}
            onBlur={(event) => save({ systemInstructions: event.target.value })}
          />
        </label>
      </section>

      <section>
        <h2>Feature access</h2>
        <button type="button" onClick={() => save({ voiceEnabled: !data.settings.voiceEnabled })}>
          Voice input: {data.settings.voiceEnabled ? "on" : "off"}
        </button>
        <button type="button" onClick={() => save({ uploadsEnabled: !data.settings.uploadsEnabled })}>
          File uploads: {data.settings.uploadsEnabled ? "on" : "off"}
        </button>
        <button type="button" onClick={() => save({ ttsEnabled: !data.settings.ttsEnabled })}>
          Text to speech: {data.settings.ttsEnabled ? "on" : "off"}
        </button>
        <label>
          Daily chat limit
          <input
            type="number"
            defaultValue={data.settings.guestDailyChatLimit}
            onBlur={(event) => save({ guestDailyChatLimit: Number(event.target.value) })}
          />
        </label>
      </section>

      <section>
        <h2>Unlimited Mode</h2>
        <p>
          Unlimited Mode removes Neko AI app quotas for the owner. It does not bypass the real
          limits, terms, or restrictions of external AI providers.
        </p>
        <button type="button" onClick={() => save({ unlimitedMode: !data.settings.unlimitedMode })}>
          {data.settings.unlimitedMode ? "Turn Unlimited Mode off" : "Turn Unlimited Mode on"}
        </button>
      </section>

      <section>
        <h2>Usage and storage</h2>
        <p>
          Workspaces {data.stats.workspaces} · Chats {data.stats.chats} · Files {data.stats.assets} ·
          Jobs {data.stats.jobs} · Storage {Math.round(data.stats.storageBytes / 1024)} KB
        </p>
        <ul>
          {data.usage.map((row, index) => (
            <li key={`${row.day}-${row.kind}-${index}`}>
              {row.day} · {row.kind} · {row.count}
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2>Users</h2>
        <ul>
          {data.users.map((user) => (
            <li key={user.id}>
              {user.displayName} · {user.email} · {user.role}
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
