"use client";

import { useBusy } from "@/lib/use-batch";

/** A block cursor and a "<" that together read as the K in Konvert. The cursor blinks while work is running. */
export function Logo() {
  const busy = useBusy();
  return (
    <span role="img" aria-label="Konvert" className="inline-flex items-baseline gap-[3px]">
      {/* 10 units tall at 20px, so every block lands on whole pixels */}
      <svg viewBox="0 0 12 10" width="24" height="20" shapeRendering="crispEdges">
        <path className={`fill-live ${busy ? "blink" : ""}`} d="M0 0h3v10H0z" />
        <path fill="currentColor" d="M8 0h4v2H8zM6 2h4v2H6zM4 4h4v2H4zM6 6h4v2H6zM8 8h4v2H8z" />
      </svg>
      <span aria-hidden className="text-[1.625rem] font-semibold leading-none tracking-tight">onvert</span>
    </span>
  );
}
