"use client";

import { useEffect, useState } from "react";
import { BRAND_LOCKUP, BRAND_NAME, BRAND_TAGLINE } from "@/lib/brand";

const STORAGE_KEY = "hassaan-funlab-welcome-seen";

export function FunLabWelcome() {
  const [visible, setVisible] = useState(false);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const seen = window.sessionStorage.getItem(STORAGE_KEY);
    if (seen || reduced) return;
    setVisible(true);
    const hideAfter = 2800;
    const timer = window.setTimeout(() => dismiss(), hideAfter);
    return () => window.clearTimeout(timer);
  }, []);

  function dismiss() {
    setLeaving(true);
    window.sessionStorage.setItem(STORAGE_KEY, "1");
    window.setTimeout(() => setVisible(false), 420);
  }

  if (!visible) return null;

  return (
    <div className={`funlab-welcome ${leaving ? "is-leaving" : ""}`} role="dialog" aria-label={`${BRAND_NAME} welcome`}>
      <div className="funlab-welcome-card">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={BRAND_LOCKUP} alt={`${BRAND_NAME}. ${BRAND_TAGLINE}`} className="funlab-welcome-logo" />
        <p className="funlab-welcome-kicker">Welcome to</p>
        <h2>{BRAND_NAME}</h2>
        <p className="funlab-welcome-tagline">{BRAND_TAGLINE}</p>
        <button type="button" className="funlab-welcome-skip" onClick={dismiss}>
          Enter FunLab
        </button>
      </div>
    </div>
  );
}
