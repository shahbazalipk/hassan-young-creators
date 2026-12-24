"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

type Challenge = { id: string; title: string; description: string };
type SubmissionState = "idle" | "pending" | "approved";

const STORAGE_KEY = "hassan-challenge-submissions";

function readStoredSubmission(challengeId: string): string {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    return parsed[challengeId] || "";
  } catch {
    return "";
  }
}

function storeSubmission(challengeId: string, submissionId: string) {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    parsed[challengeId] = submissionId;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
  } catch {
    // Ignore storage failures; the on-screen message still works for this visit.
  }
}

export function ChallengeCard({
  challenge,
  csrfToken,
}: {
  challenge: Challenge;
  csrfToken: string;
}) {
  const cardRef = useRef<HTMLElement>(null);
  const [revealed, setRevealed] = useState(false);
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [nickname, setNickname] = useState("");
  const [tried, setTried] = useState("");
  const [why, setWhy] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [submissionId, setSubmissionId] = useState("");
  const [status, setStatus] = useState<SubmissionState>("idle");

  useEffect(() => {
    setMounted(true);
    const stored = readStoredSubmission(challenge.id);
    if (stored) setSubmissionId(stored);
  }, [challenge.id]);

  useEffect(() => {
    const node = cardRef.current;
    if (!node) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setRevealed(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        setRevealed(true);
        observer.disconnect();
      },
      { threshold: 0.18, rootMargin: "0px 0px -40px 0px" }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!submissionId) return;
    let cancelled = false;

    async function refreshStatus() {
      try {
        const res = await fetch(`/api/challenges/status?id=${encodeURIComponent(submissionId)}`, {
          cache: "no-store",
        });
        const data = await res.json().catch(() => ({}));
        if (cancelled || !res.ok || !data.ok) return;
        if (data.status === "APPROVED") {
          setStatus("approved");
          setMessage("Admin approved your submission. Thanks for completing this!");
        } else if (data.status === "PENDING") {
          setStatus("pending");
          setMessage("Your submission has been sent to the admin for approval.");
        }
      } catch {
        // Keep the last known visitor message if the status check fails.
      }
    }

    refreshStatus();
    const timer = window.setInterval(refreshStatus, 8000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [submissionId]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !loading) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.body.classList.add("weekly-challenge-modal-open");
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.classList.remove("weekly-challenge-modal-open");
    };
  }, [open, loading]);

  function openModal() {
    setError("");
    setOpen(true);
  }

  function closeModal() {
    if (loading) return;
    setOpen(false);
    setError("");
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanNickname = nickname.trim();
    const cleanTried = tried.trim();
    const cleanWhy = why.trim();
    if (!cleanNickname || !cleanTried || !cleanWhy) {
      setError("Please fill in Nickname, What did you try?, and Why did you try it?.");
      return;
    }

    setLoading(true);
    setError("");
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 20000);
    try {
      const res = await fetch("/api/challenges/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          challengeId: challenge.id,
          nickname: cleanNickname,
          tried: cleanTried,
          why: cleanWhy,
          csrfToken,
        }),
        signal: controller.signal,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setError(data.error || "Could not send your submission. Please try again.");
        return;
      }
      if (!data.submissionId) {
        setError("Could not send your submission. Please try again.");
        return;
      }
      if (data.submissionId) {
        setSubmissionId(data.submissionId);
        storeSubmission(challenge.id, data.submissionId);
      }
      setStatus("pending");
      setMessage("Your submission has been sent to the admin for approval.");
      setOpen(false);
      setNickname("");
      setTried("");
      setWhy("");
    } catch (err) {
      setError(
        err instanceof DOMException && err.name === "AbortError"
          ? "Sending took too long. Please try again."
          : "Network error. Please try again."
      );
    } finally {
      window.clearTimeout(timeout);
      setLoading(false);
    }
  }

  const modal =
    mounted && open
      ? createPortal(
          <div className="weekly-challenge-modal-root">
            <button
              className="weekly-challenge-modal-backdrop"
              type="button"
              aria-label="Close submission form"
              onClick={closeModal}
            />
            <div
              className="weekly-challenge-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby={`challenge-modal-title-${challenge.id}`}
            >
              <h3 id={`challenge-modal-title-${challenge.id}`}>{challenge.title}</h3>
              <p>Tell us about your try. An admin will review it before anything is published.</p>
              <form className="weekly-challenge-form" onSubmit={onSubmit} noValidate>
                <label>
                  Nickname
                  <input
                    className="weekly-challenge-input"
                    name="nickname"
                    value={nickname}
                    onChange={(event) => setNickname(event.target.value)}
                    maxLength={40}
                    autoComplete="nickname"
                    required
                  />
                </label>
                <label>
                  What did you try?
                  <textarea
                    className="weekly-challenge-input"
                    name="tried"
                    value={tried}
                    onChange={(event) => setTried(event.target.value)}
                    rows={3}
                    maxLength={300}
                    required
                  />
                </label>
                <label>
                  Why did you try it?
                  <textarea
                    className="weekly-challenge-input"
                    name="why"
                    value={why}
                    onChange={(event) => setWhy(event.target.value)}
                    rows={3}
                    maxLength={300}
                    required
                  />
                </label>
                {loading ? <p className="weekly-challenge-loading">Sending your submission…</p> : null}
                {error ? (
                  <p className="weekly-challenge-error" role="alert">
                    {error}
                  </p>
                ) : null}
                <div className="weekly-challenge-modal-actions">
                  <button className="weekly-challenge-submit" type="submit" disabled={loading}>
                    {loading ? "Sending…" : "Submit Challenge"}
                  </button>
                  <button
                    className="weekly-challenge-cancel"
                    type="button"
                    onClick={closeModal}
                    disabled={loading}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <>
      <article
        ref={cardRef}
        className={`glass-card project-card reveal weekly-challenge-card${revealed ? " is-visible" : ""}${
          status === "approved" ? " is-completed" : ""
        }`}
      >
        <div className="project-body">
          <h3>{challenge.title}</h3>
          <p>{challenge.description}</p>
          <button
            className={`weekly-challenge-complete${status === "approved" ? " is-completed" : ""}`}
            type="button"
            onClick={openModal}
            data-cursor="link"
          >
            {status === "approved" ? <span className="weekly-challenge-check" aria-hidden="true">✓</span> : null}
            {status === "approved" ? "Completed" : "I Complete This"}
          </button>
          {message ? <p className="weekly-challenge-note">{message}</p> : null}
        </div>
      </article>
      {modal}
    </>
  );
}
