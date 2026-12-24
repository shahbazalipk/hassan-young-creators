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
    guestDailyChatLimit: number;
    guestDailyImageLimit: number;
    guestDailyVideoLimit: number;
    systemInstructions: string;
    voiceEnabled: boolean;
    uploadsEnabled: boolean;
    ttsEnabled: boolean;
  };
  providers: {
    chat: { configured: boolean };
    image: { configured: boolean };
    video: { configured: boolean };
    storage: { mode: string };
  };
  keys: { chat: boolean; image: boolean; video: boolean; note: string };
  stats: { workspaces: number; chats: number; assets: number; jobs: number; storageBytes: number; ffmpeg: boolean };
  users: Array<{ id: string; email: string; displayName: string; role: string }>;
  usage: Array<{ day: string; kind: string; count: number }>;
};

export function NikoAdmin() {
  const [csrf, setCsrf] = useState("");
  const [data, setData] = useState<AdminPayload | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function load() {
    const boot = await fetch("/api/niko/bootstrap", { cache: "no-store" }).then((res) => res.json());
    setCsrf(boot.csrfToken || "");
    const res = await fetch("/api/niko/admin", { cache: "no-store", credentials: "same-origin" });
    const json = await res.json();
    if (res.status === 403 || res.status === 401) {
      window.location.replace("/nico-ai");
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
          if (!auth?.user?.isAdmin) window.location.replace("/nico-ai");
        })
        .catch(() => window.location.replace("/nico-ai"));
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
    await load();
  }

  if (error && !data) {
    return (
      <main className="niko-admin">
        <h1>Nico AI Admin</h1>
        <p>{error}</p>
        <a href="/nico-ai">Back to Nico AI</a>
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
        <h1>Nico AI Admin</h1>
        <a href="/nico-ai">Back to Nico AI</a>
      </header>
      {error ? <p className="niko-error">{error}</p> : null}
      {notice ? <p>{notice}</p> : null}

      <section>
        <h2>Providers and API keys</h2>
        <p>{data.keys.note}</p>
        <ul>
          <li>Chat key: {data.keys.chat ? "configured on server" : "missing"}</li>
          <li>Image key: {data.keys.image ? "configured on server" : "missing"}</li>
          <li>Video key: {data.keys.video ? "configured on server" : "missing"}</li>
          <li>Storage: {data.providers.storage.mode}</li>
          <li>FFmpeg: {data.stats.ffmpeg ? "available" : "missing"}</li>
        </ul>
        <label>
          Chat provider
          <input
            defaultValue={data.settings.chatProvider}
            onBlur={(event) => save({ chatProvider: event.target.value })}
          />
        </label>
        <label>
          Image provider
          <input
            defaultValue={data.settings.imageProvider}
            onBlur={(event) => save({ imageProvider: event.target.value })}
          />
        </label>
        <label>
          Video provider
          <input
            defaultValue={data.settings.videoProvider}
            onBlur={(event) => save({ videoProvider: event.target.value })}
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
          Unlimited Mode removes Nico AI app quotas for the owner. It does not bypass the real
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
