"use client";

import { useEffect, useState } from "react";

const EXAMPLES = [
  "youtube.com/watch?v=...",
  "tiktok.com/@user/video/...",
  "instagram.com/reel/...",
  "x.com/user/status/...",
  "open.spotify.com/track/...",
  "soundcloud.com/artist/...",
];

const TYPE = 55;
const ERASE = 25;
const HOLD = 1600;
const GAP = 350;

/** Stands in for the prompt's placeholder, typing and erasing a link for each supported site. */
export function TypedHint() {
  const [{ example, length, erasing }, setStep] = useState({ example: 0, length: 0, erasing: false });
  const text = EXAMPLES[example];
  const full = length === text.length;

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setStep({ example: 0, length: EXAMPLES[0].length, erasing: false });
      return;
    }
    const wait = erasing ? (length ? ERASE : GAP) : full ? HOLD : TYPE;
    const timer = setTimeout(() => {
      if (erasing && !length)
        setStep({ example: (example + 1) % EXAMPLES.length, length: 1, erasing: false });
      else if (!erasing && full) setStep({ example, length: length - 1, erasing: true });
      else setStep({ example, length: length + (erasing ? -1 : 1), erasing });
    }, wait);
    return () => clearTimeout(timer);
  }, [example, length, erasing, full]);

  return (
    <span aria-hidden className="typed-hint">
      {text.slice(0, length)}
      {/* Steady while typing and blinking while still, like a real one */}
      <span className={`cursor ${(full && !erasing) || !length ? "blink" : ""}`} />
    </span>
  );
}
