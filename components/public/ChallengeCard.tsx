"use client";

import { FormEvent, useState } from "react";

type Challenge = { id: string; title: string; description: string };

export function ChallengeCard({
  challenge,
  csrfToken,
}: {
  challenge: Challenge;
  csrfToken: string;
}) {
  const [open, setOpen] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setMessage("");
    const form = new FormData(event.currentTarget);
    try {
      const res = await fetch("/api/challenges/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          challengeId: challenge.id,
          nickname: String(form.get("nickname") || "Anonymous Creator"),
          note: String(form.get("note") || ""),
          csrfToken,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setMessage(data.error || "Could not submit.");
        setLoading(false);
        return;
      }
      setMessage(data.message);
      if (data.celebrate) launchConfetti();
      event.currentTarget.reset();
    } catch {
      setMessage("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <article className={`glass-card project-card reveal weekly-challenge-card${completed ? " is-completed" : ""}`}>
      <div className="project-body">
        <h3>{challenge.title}</h3>
        <p>{challenge.description}</p>
        <button
          className={`weekly-challenge-complete${completed ? " is-completed" : ""}`}
          type="button"
          aria-pressed={completed}
          onClick={() => {
            setCompleted(true);
            setOpen((value) => !value);
          }}
          data-cursor="link"
        >
          {completed ? <span className="weekly-challenge-check" aria-hidden="true">✓</span> : null}
          {completed ? "Completed" : "I Complete This"}
        </button>
        {open ? (
          <form className="weekly-challenge-form" onSubmit={onSubmit}>
            <label>
              Nickname
              <input className="weekly-challenge-input" name="nickname" defaultValue="Anonymous Creator" maxLength={40} />
            </label>
            <label>
              What did you try? (no private details)
              <textarea
                className="weekly-challenge-input"
                name="note"
                rows={3}
                required
                minLength={3}
                maxLength={300}
                placeholder="Tell us what you made"
              />
            </label>
            <button className="weekly-challenge-submit" type="submit" disabled={loading}>
              {loading ? "Sending…" : "Send for approval"}
            </button>
          </form>
        ) : null}
        {message ? <p className="weekly-challenge-note">{message}</p> : null}
      </div>
    </article>
  );
}

function launchConfetti() {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduced) return;
  const colors = ["#3de7ff", "#9b6bff", "#ffd166", "#ff7a6e", "#5dffb0"];
  for (let i = 0; i < 28; i += 1) {
    const piece = document.createElement("span");
    piece.className = "confetti-piece";
    piece.style.left = `${Math.random() * 100}vw`;
    piece.style.background = colors[i % colors.length];
    piece.style.animationDelay = `${Math.random() * 0.25}s`;
    document.body.appendChild(piece);
    window.setTimeout(() => piece.remove(), 1800);
  }
}
